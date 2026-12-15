"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { Programme } from "@/lib/types";

export type BatchItem = {
  submissionId: number;
  studentName: string;
  status: string; // uploaded | assigned | transcribed | graded | reviewed | absent
  hasReport: boolean;
  /** Whether this paper's mistakes have been sorted into the error mechanisms. */
  hasErrorTags: boolean;
};

type Stage = "transcribe" | "grade" | "report" | "errorTags" | "all";
type Phase = "queued" | "working" | "done" | "flags" | "error" | "skipped";

const PHASE_CLASS: Record<Phase, string> = {
  queued: "bg-slate-100 text-slate-600",
  working: "bg-amber-100 text-amber-800",
  done: "bg-emerald-100 text-emerald-800",
  flags: "bg-rose-100 text-rose-800",
  error: "bg-rose-100 text-rose-800",
  skipped: "bg-slate-100 text-slate-400",
};

/** A class stage as the server keeps it (lib/runs/class-run.ts). */
type ServerRun = {
  stage: Stage;
  items: { submissionId: number; phase: Phase; detail: string }[];
  startedAt: string;
  finishedAt?: string;
  stopRequested: boolean;
};

export function RunAllPipeline({
  assessmentId,
  items,
  programme,
  project = false,
  coreSkills = true,
}: {
  assessmentId: number;
  items: BatchItem[];
  programme: Programme;
  /** A project: the files are read rather than transcribed, and there are no mistakes to sort. */
  project?: boolean;
  /** Mathematics: mistakes are also sorted by the core skill they went wrong in. */
  coreSkills?: boolean;
}) {
  const router = useRouter();
  // The stage runs in the app's server, not in this tab: the page follows it, and
  // picks it up again when it is opened while one is going.
  const [run, setRun] = useState<ServerRun | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [poll, setPoll] = useState(0);
  const followed = useRef(false);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  void programme;

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function tick() {
      const json = (await fetch(`/api/runs?assessmentId=${assessmentId}`, { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => null)) as { run?: ServerRun | null } | null;
      if (cancelled) return;
      const current = json?.run ?? null;
      if (current && !current.finishedAt) {
        followed.current = true;
        setRun(current);
        timer = setTimeout(tick, 2000);
      } else if (followed.current) {
        // It finished while this page was open: show how it went, and the new statuses.
        followed.current = false;
        setRun(current);
        router.refresh();
      }
    }
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [assessmentId, poll, router]);

  const activeStage: Stage | null = run && !run.finishedAt ? run.stage : null;
  const phases: Record<number, Phase> = Object.fromEntries((run?.items ?? []).map((i) => [i.submissionId, i.phase]));
  const detail: Record<number, string> = Object.fromEntries((run?.items ?? []).map((i) => [i.submissionId, i.detail]));

  if (items.length === 0) return null;

  // Which submissions each stage will act on (the rest are skipped as already done / not ready).
  const toTranscribe = items.filter((i) => i.status === "assigned" || i.status === "uploaded");
  const toGrade = items.filter((i) => i.status === "transcribed");
  const toReport = items.filter(
    (i) => (i.status === "graded" || i.status === "reviewed") && !i.hasReport
  );
  // Reads the marking already written, so it only needs the paper to be graded.
  // A project has no marked questions, so no mistakes to sort.
  const toTag = project
    ? []
    : items.filter((i) => (i.status === "graded" || i.status === "reviewed") && !i.hasErrorTags);
  // Anything already transcribed can be run again — including work already graded or
  // already reported, which the staged buttons deliberately skip. That is the case this
  // picker exists for: the markscheme, the rubric, its descriptors or the way reports
  // are written changed after a class was marked.
  // Everything a paper still needs, in one run: read, marked, report written.
  const toRunThrough = items.filter(
    (i) =>
      i.status === "assigned" ||
      i.status === "transcribed" ||
      ((i.status === "graded" || i.status === "reviewed") && !i.hasReport)
  );
  const rerunnable = items.filter(
    (i) => i.status === "transcribed" || i.status === "graded" || i.status === "reviewed"
  );
  const chosen = rerunnable.filter((i) => selected.has(i.submissionId));
  // A report needs marks to describe, so only graded work can have one written.
  const chosenForReport = chosen.filter((i) => i.status === "graded" || i.status === "reviewed");

  function toggleSelected(submissionId: number) {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(submissionId)) next.delete(submissionId);
      else next.add(submissionId);
      return next;
    });
  }

  async function runStage(stage: Stage, eligible: BatchItem[]) {
    setStartError(null);
    const res = await fetch("/api/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "start", assessmentId, stage, submissionIds: eligible.map((i) => i.submissionId) }),
    }).catch(() => null);
    const json = (await res?.json().catch(() => null)) as { run?: ServerRun; error?: string } | null;
    if (!res || !res.ok) setStartError(json?.error ?? "Could not start the stage. Try again.");
    if (json?.run) setRun(json.run);
    setPoll((n) => n + 1);
  }

  async function stopStage() {
    await fetch("/api/runs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "stop", assessmentId }),
    }).catch(() => null);
    setPoll((n) => n + 1);
  }

  const busy = activeStage !== null;
  const doneCount = items.filter((i) => phases[i.submissionId] === "done").length;
  const flagCount = items.filter((i) => phases[i.submissionId] === "flags").length;
  const errorCount = items.filter((i) => phases[i.submissionId] === "error").length;
  const showList = Object.keys(phases).length > 0;

  /**
   * One row per stage. Exactly one is normally live — the stage you can do now
   * — so the button's own label carries the count and the state rather than
   * making you read it off a number in brackets.
   */
  const stageRow = (
    stage: Stage,
    index: number,
    verb: string,
    doneLabel: string,
    waitingFor: string | null,
    eligible: BatchItem[],
    note: string,
    hidden = false
  ) => {
    const live = eligible.length > 0;
    const label =
      activeStage === stage
        ? "Running…"
        : live
          ? `${verb} ${eligible.length}`
          : waitingFor
            ? `${verb} — waiting on ${waitingFor}`
            : doneLabel;
    return (
      <li className={hidden ? "hidden" : "flex flex-wrap items-center gap-4"}>
        <span
          className={
            live
              ? "w-5 font-display text-xl font-bold text-slate-900"
              : "w-5 font-display text-xl font-bold text-slate-400"
          }
        >
          {index}
        </span>
        <button
          onClick={() => runStage(stage, eligible)}
          disabled={busy || !live}
          className="min-w-[13rem] rounded-md bg-blue-600 px-4 py-2.5 text-left text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:border disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400"
        >
          {label}
        </button>
        <span className="flex-[1_1_16rem] text-sm text-slate-700">{note}</span>
      </li>
    );
  };

  return (
    <div className="look-panel mt-5 rounded-lg border border-slate-200 bg-white p-7">
      <h2 className="text-xl font-semibold">Run the class in stages</h2>
      <p className="mt-1 max-w-[64ch] text-[15px] text-slate-700">
        One stage for everyone, then check your work, then the next. A few students run at once. A stage
        keeps going if you leave this page, and shows here again when you come back. Students already
        through a stage are skipped.
      </p>

      <div className="mt-5 flex flex-wrap items-center gap-4 rounded-md border border-slate-200 bg-slate-50 p-4">
        <button
          onClick={() => runStage("all", toRunThrough)}
          disabled={busy || toRunThrough.length === 0}
          className="min-w-[13rem] rounded-md bg-blue-600 px-4 py-2.5 text-left text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:border disabled:border-slate-200 disabled:bg-slate-50 disabled:text-slate-400"
        >
          {activeStage === "all"
            ? "Running…"
            : toRunThrough.length > 0
              ? `Do everything for ${toRunThrough.length}`
              : "Everything · all done"}
        </button>
        <span className="flex-[1_1_16rem] text-sm text-slate-700">
          {project ? "Reads" : "Transcribes"}, grades and writes the report for each student in one go, with no
          stop in between. A part it could not read no longer holds a paper up: it is marked without it and
          flagged for you to check. Or go stage by stage below.
        </span>
      </div>

      <ol className="mt-6 space-y-3.5">
        {stageRow(
          "transcribe",
          1,
          project ? "Read the files of" : "Transcribe",
          project ? "Files · all read" : "Transcribe · all done",
          null,
          toTranscribe,
          project
            ? "Reads each file as typed and describes its charts; nothing is retyped. Then open a student's Review page to see what was read."
            : "Looks twice at anything it could not read. What is still unreadable is flagged on the student's Review page; grading does not wait for it."
        )}
        {stageRow(
          "grade",
          2,
          "Grade",
          "Grade · all done",
          toTranscribe.length > 0 ? (project ? "reading" : "transcription") : null,
          toGrade,
          project
            ? "One judgement per criterion against its descriptors, plus the formula check on each spreadsheet. Levels stay provisional until you review them."
            : "Then review the marks on each paper. Levels stay provisional until you do."
        )}
        {stageRow(
          "report",
          3,
          "Write reports for",
          "Reports · all written",
          toGrade.length > 0 ? "grading" : null,
          toReport,
          "Writes the report and the Toddle comment for each."
        )}
        {stageRow(
          "errorTags",
          4,
          "Sort the mistakes on",
          "Mistakes · all sorted",
          toGrade.length > 0 ? "grading" : null,
          toTag,
          coreSkills
            ? "Reads the marking you already have and sorts what went wrong, and in which core skill, onto each student's page. Nothing is re-marked."
            : "Reads the marking you already have and sorts what went wrong, by your kinds of mistake, onto each student's page. Nothing is re-marked.",
          project
        )}
      </ol>

      {/* Uncontrolled: <details> already owns its open state, and React does not
          reliably round-trip a controlled `open` through the toggle event, which
          left this stuck shut. */}
      {rerunnable.length > 0 && (
        <details className="mt-7 border-t border-slate-100 pt-5">
          <summary className="cursor-pointer text-sm font-semibold text-slate-900">
            Run again — pick students ({rerunnable.length} available)
          </summary>
          <div className="mt-3">
              <p className="max-w-[70ch] text-sm leading-relaxed text-slate-700">
                For work that has already been through a stage, which the buttons above skip. Grading
                again replaces the AI&rsquo;s marks, evidence and levels, and keeps the marks you
                saved, the levels you set on B/C/D and the descriptors you ticked. Writing the report
                again replaces its text — including one you had approved, which goes back to draft.
                {!project && (
                  <>
                    {" "}
                    Transcribing again reads the scan from the start: it replaces what was read
                    before, including any fixes you made to the reading, and the paper then needs
                    grading again.
                  </>
                )}
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setSelected(new Set(rerunnable.map((i) => i.submissionId)))}
                  className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50"
                >
                  Select all
                </button>
                <button
                  type="button"
                  onClick={() => setSelected(new Set())}
                  className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-50"
                >
                  Clear
                </button>
                {/* A reading that went wrong for a whole class (question labels that did not
                    line up) could not be redone: only grading and reports were offered here. */}
                {!project && (
                  <button
                    type="button"
                    onClick={() => runStage("transcribe", chosen)}
                    disabled={busy || chosen.length === 0}
                    className="rounded-md border border-blue-600 bg-white px-3 py-1.5 text-sm font-medium text-blue-700 hover:bg-blue-50 disabled:cursor-not-allowed disabled:border-slate-300 disabled:text-slate-400"
                  >
                    {activeStage === "transcribe" ? "Transcribing…" : `Transcribe ${chosen.length} selected`}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => runStage("grade", chosen)}
                  disabled={busy || chosen.length === 0}
                  className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  {activeStage === "grade" ? "Grading…" : `Grade ${chosen.length} selected`}
                </button>
                <button
                  type="button"
                  onClick={() => runStage("report", chosenForReport)}
                  disabled={busy || chosenForReport.length === 0}
                  title={
                    chosen.length !== chosenForReport.length
                      ? "Students who have not been graded yet have nothing to report on."
                      : undefined
                  }
                  className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                >
                  {activeStage === "report"
                    ? "Writing reports…"
                    : `Write reports for ${chosenForReport.length} selected`}
                </button>
              </div>
              <ul className="mt-2 grid grid-cols-1 gap-x-4 sm:grid-cols-2 lg:grid-cols-3">
                {rerunnable.map((i) => (
                  <li key={i.submissionId}>
                    <label className="flex items-center gap-2 py-0.5 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={selected.has(i.submissionId)}
                        onChange={() => toggleSelected(i.submissionId)}
                        disabled={busy}
                        className="h-3.5 w-3.5 accent-slate-900"
                      />
                      <span>{i.studentName}</span>
                      <span className="text-xs text-slate-400">{i.status}</span>
                    </label>
                  </li>
                ))}
              </ul>
          </div>
        </details>
      )}

      {startError && <p className="mt-3 text-sm text-rose-700">{startError}</p>}

      {busy && (
        <button
          onClick={stopStage}
          disabled={run?.stopRequested}
          className="mt-3 rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100"
        >
          {run?.stopRequested ? "Stopping after the current students…" : "Stop after current student"}
        </button>
      )}

      {showList && (
        <div className="mt-3">
          <p className="text-sm text-slate-600">
            {doneCount} done{flagCount > 0 ? ` · ${flagCount} need review` : ""}
            {errorCount > 0 ? ` · ${errorCount} errored` : ""}
          </p>
          <ul className="mt-2 divide-y divide-slate-100 rounded-md border border-slate-200">
            {items.map((i) => {
              const phase = phases[i.submissionId] ?? "queued";
              if (phase === "skipped") return null;
              return (
                <li
                  key={i.submissionId}
                  className="flex items-center justify-between gap-3 px-3 py-2 text-sm"
                >
                  {/* "Needs review" and "Error" are resolved on the paper, so every
                      name opens it. */}
                  <Link
                    href={`/submissions/${i.submissionId}`}
                    className="font-medium text-slate-800 underline decoration-slate-300 underline-offset-2 hover:decoration-slate-500"
                  >
                    {i.studentName}
                  </Link>
                  <span className="flex items-center gap-2">
                    {detail[i.submissionId] && (
                      <span className="text-xs text-slate-500">{detail[i.submissionId]}</span>
                    )}
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-medium ${PHASE_CLASS[phase]}`}
                    >
                      {phase === "working"
                        ? activeStage === "all"
                          ? "Working…"
                          : activeStage === "transcribe"
                          ? project ? "Reading…" : "Transcribing…"
                          : activeStage === "grade"
                            ? "Grading…"
                            : activeStage === "errorTags"
                              ? "Sorting…"
                              : "Writing report…"
                        : phase === "done"
                          ? "Done ✓"
                          : phase === "flags"
                            ? "Needs review"
                            : phase === "error"
                              ? "Error"
                              : "Queued"}
                    </span>
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
