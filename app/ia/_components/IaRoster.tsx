"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { IA_MILESTONES, type IaMilestone } from "@/lib/types";
import { MILESTONE_LABELS } from "./DeadlineEditor";
import { bulkSaveTopicsAction, bulkSetMilestoneAction } from "../actions";
import { finalMarked, upToDate, useClassRun, type ClassFeedbackRow } from "./useClassRun";

export type RosterRow = {
  student: { id: number; name: string };
  doneMap: Record<string, string>;
  topic: string;
  /** The latest draft feedback's level per criterion; null when there is no feedback yet. */
  draftLevels: { criterion: string; level: number; max: number }[] | null;
  /** The feedback is older than the latest draft, or out of step with its math check. */
  levelsStale: boolean;
};

const CRITERION_NAMES: Record<string, string> = {
  A: "Presentation",
  B: "Mathematical communication",
  C: "Personal engagement",
  D: "Reflection",
  E: "Use of mathematics",
};

/** Same colours as the feedback cards: green above half the criterion's points, orange at half or below. */
function levelStyle(level: number, max: number): string {
  return max > 0 && level > max / 2 ? "bg-emerald-100 text-emerald-800" : "bg-orange-100 text-orange-800";
}

/** "2026-09-15 …" as "Sep 15th", so a milestone fits on one line. */
function shortDate(date?: string): string {
  if (!date) return "";
  const d = new Date(`${date.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return date.slice(0, 10);
  const day = d.getDate();
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? "th" : ["th", "st", "nd", "rd"][day % 10] ?? "th";
  return `${d.toLocaleDateString("en-US", { month: "short" })} ${day}${suffix}`;
}

type Status = "done" | "late" | "pending";

function statusOf(done: string | undefined, due: string | undefined): Status {
  if (done) return "done";
  if (due && new Date(due) < new Date()) return "late";
  return "pending";
}

function Chip({ status, date }: { status: Status; date?: string }) {
  if (status === "done")
    return (
      <span
        className="whitespace-nowrap rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800"
        title={date?.slice(0, 10)}
      >
        ✓ {shortDate(date)}
      </span>
    );
  if (status === "late")
    return (
      <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-800">
        Late
      </span>
    );
  return (
    <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
      Pending
    </span>
  );
}

export function IaRoster({
  rows,
  deadlineMap,
  classId,
  criteria,
  total = 20,
  feedback,
  mathematics = true,
}: {
  rows: RosterRow[];
  deadlineMap: Record<string, string>;
  /** The class shown, whose page is where students are added. */
  classId: number;
  /** Another subject's IA criteria; left out for mathematics, whose five are below. */
  criteria?: { key: string; name: string }[];
  /** The IA total: 20 for the maths exploration. */
  total?: number;
  /**
   * Where each student's draft feedback stands. Given, the table also runs the
   * draft feedback for the students ticked in it; left out (a scheme that is not
   * ready), it only tracks milestones and topics.
   */
  feedback?: ClassFeedbackRow[];
  /** False for another subject's IA: there is no math check to run or show. */
  mathematics?: boolean;
}) {
  const letters = criteria ? criteria.map((c) => c.key) : ["A", "B", "C", "D", "E"];
  const nameOf = (k: string) => criteria?.find((c) => c.key === k)?.name ?? CRITERION_NAMES[k];
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [bulkMilestone, setBulkMilestone] = useState<IaMilestone>("topic_proposed");
  const [topics, setTopics] = useState<Record<number, string>>(() =>
    Object.fromEntries(rows.map((r) => [r.student.id, r.topic ?? ""]))
  );
  const [pasteText, setPasteText] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const originalTopics = useMemo(
    () => Object.fromEntries(rows.map((r) => [r.student.id, r.topic ?? ""])),
    [rows]
  );
  const allSelected = selected.size === rows.length && rows.length > 0;

  // Draft feedback, run from this table: for the students ticked, or, with none
  // ticked, for everyone who needs it.
  const classRun = useClassRun(classId);
  const [skipDone, setSkipDone] = useState(true);
  const feedbackOf = new Map((feedback ?? []).map((r) => [r.studentId, r]));
  const withDraft = (feedback ?? []).filter((r) => r.draftAt && r.explorationId != null);
  const picked = withDraft.filter((r) => selected.has(r.studentId));
  const usingPicked = selected.size > 0;
  const queue = withDraft.filter((r) => !(skipDone && upToDate(r)));
  const allList = usingPicked ? picked : queue;
  const mathList = usingPicked ? picked : withDraft.filter((r) => !r.mathDone);
  // The written feedback is made from the criteria, so only students who have them.
  const studentList = allList.filter((r) => r.feedbackAt);
  // The comments can be rewritten for any student who has feedback, approved or not.
  const commentsList = (usingPicked ? picked : withDraft).filter((r) => r.feedbackAt);
  const forN = (n: number) => `${n} ${usingPicked ? "selected " : ""}student${n === 1 ? "" : "s"}`;
  const { running, mine } = classRun;
  const stateOf = (studentId: number) => mine?.items.find((i) => i.studentId === studentId);
  // Finals are marked in their own way (lib/ia/marking.ts), so they have their own
  // list and their own status: a student with a final uploaded, marked or not.
  const withFinal = (feedback ?? []).filter((r) => r.finalAt && r.explorationId != null);
  const finalList = usingPicked
    ? withFinal.filter((r) => selected.has(r.studentId))
    : withFinal.filter((r) => !finalMarked(r));
  const finalRun = mine?.job === "final";
  const failed = mine && mine.finishedAt
    ? (finalRun ? withFinal : withDraft).filter((r) => stateOf(r.studentId)?.state === "error")
    : [];
  const counted = mine ? mine.items.filter((i) => i.state === "done" || i.state === "error").length : 0;
  const cannotStart = classRun.busy || !!running;
  const stepButton =
    "rounded-md border border-slate-300 bg-white px-3 py-1.5 font-medium hover:bg-slate-100 disabled:opacity-50";

  /** One student's draft feedback in a few words, or what the run is doing with them. */
  function draftStatus(studentId: number): { text: string; tone: "good" | "warn" | "plain" | "busy" | "bad" } | null {
    const st = finalRun ? undefined : stateOf(studentId);
    if (st?.state === "running") return { text: "Working…", tone: "busy" };
    if (st?.state === "waiting") return { text: "Waiting", tone: "plain" };
    if (st?.state === "error") return { text: st.note ?? "Failed", tone: "bad" };
    if (st?.state === "done" && st.note) return { text: `Done — ${st.note}`, tone: "warn" };
    const r = feedbackOf.get(studentId);
    if (!r) return null;
    if (!r.draftAt) return { text: "No draft yet", tone: "plain" };
    if (!r.feedbackAt) return { text: "No feedback yet", tone: "warn" };
    if (r.feedbackAt < r.draftAt) return { text: "Older than the draft", tone: "warn" };
    if (r.mathState === "math-newer") return { text: "Math check is newer", tone: "warn" };
    if (r.mathState !== "ok") return { text: "No math check in it", tone: "warn" };
    if (mathematics && !r.mathDone) return { text: "No math check", tone: "warn" };
    return { text: `Up to date · ${shortDate(r.feedbackAt)}`, tone: "good" };
  }

  /** One student's final in a few words; nothing until a final is uploaded. */
  function finalStatus(studentId: number): { text: string; tone: "good" | "warn" | "plain" | "busy" | "bad" } | null {
    const st = finalRun ? stateOf(studentId) : undefined;
    if (st?.state === "running") return { text: "Marking the final…", tone: "busy" };
    if (st?.state === "waiting") return { text: "Final: waiting", tone: "plain" };
    if (st?.state === "error") return { text: `Final: ${st.note ?? "failed"}`, tone: "bad" };
    if (st?.state === "done" && st.note) return { text: `Final: ${st.note}`, tone: "warn" };
    const r = feedbackOf.get(studentId);
    if (!r?.finalAt) return null;
    if (!r.marksAt) return { text: "Final: not marked yet", tone: "warn" };
    if (r.marksAt < r.finalAt) return { text: "Final: marks older than the final", tone: "warn" };
    if (!r.marksApproved) return { text: "Final: marked, for you to check", tone: "warn" };
    return { text: `Final: approved · ${shortDate(r.marksAt)}`, tone: "good" };
  }

  function toggle(id: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }
  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.student.id)));
  }

  function applyMilestone(complete: boolean) {
    if (selected.size === 0) {
      setMessage("Select at least one student first.");
      return;
    }
    setMessage(null);
    startTransition(async () => {
      const res = await bulkSetMilestoneAction([...selected], bulkMilestone, complete);
      if (res.error) setMessage(res.error);
      else {
        setMessage(
          `${complete ? "Marked" : "Cleared"} “${MILESTONE_LABELS[bulkMilestone]}” for ${res.changed} student${res.changed === 1 ? "" : "s"}.`
        );
        setSelected(new Set());
        router.refresh();
      }
    });
  }

  // Fill the topic inputs from a pasted block: one topic per line, in the row order shown.
  function applyPaste() {
    const lines = pasteText.replace(/\r/g, "").split("\n");
    setTopics((prev) => {
      const next = { ...prev };
      rows.forEach((r, i) => {
        if (i < lines.length && lines[i].trim() !== "") next[r.student.id] = lines[i].trim();
      });
      return next;
    });
    setMessage(`Filled ${Math.min(lines.filter((l) => l.trim()).length, rows.length)} topic(s) — review, then Save topics.`);
  }

  function saveTopics() {
    const entries = rows
      .map((r) => ({ studentId: r.student.id, topic: topics[r.student.id] ?? "" }))
      .filter((e) => e.topic !== (originalTopics[e.studentId] ?? ""));
    if (entries.length === 0) {
      setMessage("No topic changes to save.");
      return;
    }
    setMessage(null);
    startTransition(async () => {
      const res = await bulkSaveTopicsAction(entries);
      if (res.error) setMessage(res.error);
      else {
        setMessage(`Saved ${res.changed} topic${res.changed === 1 ? "" : "s"}.`);
        router.refresh();
      }
    });
  }

  if (rows.length === 0) {
    return (
      <p className="mt-3 rounded border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-500">
        No students in this class yet —{" "}
        <Link href={`/classes/${classId}`} className="underline underline-offset-2">
          add them on the class page
        </Link>
        .
      </p>
    );
  }

  return (
    <div className="mt-3 space-y-4">
      {/* Draft feedback, for the students ticked in the table below; marking the
          final versions is a different job with its own group under it. */}
      {feedback && (
        <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Drafts</span>
            {withDraft.length === 0 ? (
              <span className="text-slate-600">No drafts uploaded in this class yet.</span>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => classRun.start("all", allList)}
                  disabled={cannotStart || allList.length === 0}
                  title={
                    mathematics
                      ? "Math check (reused when done), the criteria, and the student's written feedback"
                      : "The criteria and the student's written feedback"
                  }
                  className="rounded-md bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {running && mine?.job === "all"
                    ? `Running draft feedback… ${counted} of ${mine.items.length}`
                    : `Run draft feedback for ${forN(allList.length)}`}
                </button>
                {running && mine && mine.job !== "all" && !finalRun && (
                  <span className="text-blue-700">
                    Working… {counted} of {mine.items.length}
                  </span>
                )}
                {running && mine && !finalRun && (
                  <button type="button" onClick={classRun.stop} disabled={running.stopRequested} className={stepButton}>
                    {running.stopRequested ? "Stopping…" : "Stop after the current ones"}
                  </button>
                )}
                {!running && failed.length > 0 && mine && !finalRun && (
                  <button type="button" onClick={() => classRun.start(mine.job, failed)} className={stepButton}>
                    Retry the {failed.length} that failed
                  </button>
                )}
                <span className="text-slate-600">
                  {usingPicked
                    ? "for the students ticked below, up to date or not"
                    : "for everyone who needs it; tick students below to choose"}
                </span>
              </>
            )}
          </div>
          {withDraft.length > 0 && (
            <details>
              <summary className="cursor-pointer text-slate-700">One step only, and options</summary>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => classRun.start("feedback", allList)}
                  disabled={cannotStart || allList.length === 0}
                  title="Only the criteria (levels, checklist, highlights) and the cover note"
                  className={stepButton}
                >
                  Criteria only ({allList.length})
                </button>
                {mathematics && (
                  <button
                    type="button"
                    onClick={() => classRun.start("math", mathList)}
                    disabled={cannotStart || mathList.length === 0}
                    title={
                      usingPicked
                        ? "Only the math check, redone for the students ticked"
                        : "Only the math check, for students whose latest draft has none"
                    }
                    className={stepButton}
                  >
                    Math check only ({mathList.length})
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => classRun.start("student", studentList)}
                  disabled={cannotStart || studentList.length === 0}
                  title="Only the student's written feedback, from the criteria as they stand"
                  className={stepButton}
                >
                  Student feedback only ({studentList.length})
                </button>
                <button
                  type="button"
                  onClick={() => classRun.start("comments", commentsList)}
                  disabled={cannotStart || commentsList.length === 0}
                  title="Only the comments on the annotated drafts, put in plain words for the student. Levels, written feedback and approval are not changed."
                  className={stepButton}
                >
                  Rewrite comments for the student ({commentsList.length})
                </button>
                <label className={`flex items-center gap-2 ${usingPicked ? "text-slate-400" : "text-slate-600"}`}>
                  <input
                    type="checkbox"
                    checked={skipDone}
                    disabled={!!running || usingPicked}
                    onChange={(e) => setSkipDone(e.target.checked)}
                  />
                  Skip students whose feedback is up to date
                </label>
              </div>
              <p className="mt-2 text-xs text-slate-500">
                Running again keeps your comments and checklist changes; the AI&rsquo;s parts are replaced. It runs in
                the app, two students at a time: you can leave this page and come back. Nothing is sent to students.
              </p>
            </details>
          )}
          {/* Finals: a different job from the drafts, with its own button and status. */}
          {withFinal.length > 0 && (
            <div className="space-y-1 border-t border-slate-200 pt-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-600">Finals</span>
                <button
                  type="button"
                  onClick={() => classRun.start("final", finalList)}
                  disabled={cannotStart || finalList.length === 0}
                  title={
                    mathematics
                      ? "Rechecks the mathematics, looks for what was done about the draft feedback, then marks against the rubric and the checklist"
                      : "Looks for what was done about the draft feedback, then marks against the rubric"
                  }
                  className="rounded-md bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {running && finalRun
                    ? `Marking finals… ${counted} of ${mine.items.length}`
                    : `Mark finals for ${forN(finalList.length)}`}
                </button>
                {running && finalRun && (
                  <button type="button" onClick={classRun.stop} disabled={running.stopRequested} className={stepButton}>
                    {running.stopRequested ? "Stopping…" : "Stop after the current ones"}
                  </button>
                )}
                {!running && failed.length > 0 && finalRun && (
                  <button type="button" onClick={() => classRun.start("final", failed)} className={stepButton}>
                    Retry the {failed.length} that failed
                  </button>
                )}
                <span className="text-slate-600">
                  {usingPicked
                    ? "for the students ticked below who have a final, marked already or not"
                    : `for finals not marked yet (${withFinal.length} uploaded)`}
                </span>
              </div>
              <p className="text-xs text-slate-500">
                The marks are proposals for you to check and approve on each student&rsquo;s page. Marking a final
                again starts fresh: it replaces marks you changed for that student. The comments are written for the
                moderator, not the student.
              </p>
            </div>
          )}
          {classRun.otherClassRunning && (
            <p className="text-amber-800">
              A run for another class is going. Wait for it to finish, or stop it, before starting one here.
            </p>
          )}
          {classRun.message && <p className="text-blue-700">{classRun.message}</p>}
        </div>
      )}

      {/* Bulk milestone toolbar */}
      <div className="flex flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
        <span className="font-medium text-slate-700">{selected.size} selected</span>
        <span className="text-slate-400">·</span>
        <label className="text-slate-600">Mark</label>
        <select
          value={bulkMilestone}
          onChange={(e) => setBulkMilestone(e.target.value as IaMilestone)}
          className="rounded border border-slate-300 px-2 py-1 text-sm"
        >
          {IA_MILESTONES.map((m) => (
            <option key={m} value={m}>
              {MILESTONE_LABELS[m]}
            </option>
          ))}
        </select>
        <button
          onClick={() => applyMilestone(true)}
          disabled={pending}
          className="rounded-md bg-emerald-600 px-3 py-1 font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          as done
        </button>
        <button
          onClick={() => applyMilestone(false)}
          disabled={pending}
          className="rounded-md border border-slate-300 px-3 py-1 font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
        >
          clear
        </button>
      </div>

      {/* Paste topics */}
      <details className="rounded-md border border-slate-200 bg-white p-3 text-sm">
        <summary className="cursor-pointer font-medium text-slate-700">
          Paste topics (one per line, in the order below)
        </summary>
        <textarea
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
          rows={6}
          placeholder={
            criteria
              ? "First student's topic\nSecond student's topic\n..."
              : "Modelling the spread of a virus\nOptimising a bakery's profit\n..."
          }
          className="mt-2 w-full rounded border border-slate-300 p-2 font-mono text-xs"
        />
        <button
          onClick={applyPaste}
          type="button"
          className="mt-2 rounded-md bg-slate-800 px-3 py-1 font-medium text-white hover:bg-slate-700"
        >
          Fill rows below
        </button>
      </details>

      {message && <p className="text-sm text-blue-700">{message}</p>}

      <p className="text-sm text-slate-600">
        {letters.length > 1 ? `${letters[0]}–${letters[letters.length - 1]}` : letters[0]} and Total are the
        levels on each student&rsquo;s draft feedback (green above half the points, orange half or below;
        faded with ↻ when the feedback is out of date).{" "}
        Click a student (or <span className="font-medium">Open</span>) to go to their {criteria ? "IA" : "exploration"} —
        that&rsquo;s where you upload the <span className="font-medium">draft</span> or{" "}
        <span className="font-medium">final</span> and generate feedback or marks.
      </p>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-slate-500">
              <th className="px-3 py-2">
                <input type="checkbox" checked={allSelected} onChange={toggleAll} aria-label="Select all" />
              </th>
              <th className="px-4 py-2 font-medium">Student</th>
              {letters.map((c) => (
                <th key={c} className="px-1 py-2 text-center font-medium" title={`Draft level — ${nameOf(c)}`}>
                  {c}
                </th>
              ))}
              <th className="px-2 py-2 text-center font-medium" title={`Draft total out of ${total}`}>
                Total
              </th>
              {IA_MILESTONES.map((m) => (
                <th key={m} className="look-hide px-3 py-2 font-medium">
                  {MILESTONE_LABELS[m]}
                </th>
              ))}
              {/* The new look folds the six date columns into a strip and the next step. */}
              <th className="look-only px-3 py-2 font-medium">Milestones</th>
              <th className="look-only px-3 py-2 font-medium">Next</th>
              <th className="px-4 py-2 font-medium">Topic</th>
              <th className="px-4 py-2 font-medium">{feedback ? "Draft feedback" : "Feedback"}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ student, doneMap, draftLevels, levelsStale }) => (
              <tr key={student.id} className="border-b border-slate-100 last:border-0">
                <td className="px-3 py-2">
                  <input
                    type="checkbox"
                    checked={selected.has(student.id)}
                    onChange={() => toggle(student.id)}
                    aria-label={`Select ${student.name}`}
                  />
                </td>
                <td className="whitespace-nowrap px-4 py-2 font-medium">
                  <Link
                    href={`/ia/${student.id}`}
                    className="text-blue-700 underline decoration-blue-300 underline-offset-2 hover:decoration-blue-600"
                  >
                    {student.name}
                  </Link>
                </td>
                {letters.map((c) => {
                  const l = draftLevels?.find((x) => x.criterion === c);
                  return (
                    <td key={c} className="px-1 py-2 text-center">
                      {l ? (
                        <span
                          className={`inline-block min-w-9 rounded-full px-1.5 py-0.5 text-xs font-semibold tabular-nums ${levelStyle(l.level, l.max)} ${levelsStale ? "opacity-50" : ""}`}
                          title={`${nameOf(c)}: ${l.level} of ${l.max} on the draft${levelsStale ? " (out of date — regenerate the feedback)" : ""}`}
                        >
                          {l.level}/{l.max}
                        </span>
                      ) : (
                        <span className="text-slate-300">–</span>
                      )}
                    </td>
                  );
                })}
                <td className="whitespace-nowrap px-2 py-2 text-center font-semibold tabular-nums text-slate-700">
                  {draftLevels ? (
                    <span title={levelsStale ? "Out of date — regenerate the feedback" : "Draft total"} className={levelsStale ? "text-slate-400" : ""}>
                      {draftLevels.reduce((s, x) => s + x.level, 0)}/{total}{levelsStale ? " ↻" : ""}
                    </span>
                  ) : (
                    <span className="font-normal text-slate-300">–</span>
                  )}
                </td>
                {IA_MILESTONES.map((m) => (
                  <td key={m} className="look-hide px-3 py-2">
                    <Chip status={statusOf(doneMap[m], deadlineMap[m])} date={doneMap[m]} />
                  </td>
                ))}
                <td className="look-only whitespace-nowrap px-3 py-2">
                  <span className="inline-flex gap-1">
                    {IA_MILESTONES.map((m) => {
                      const status = statusOf(doneMap[m], deadlineMap[m]);
                      const due = deadlineMap[m] ? shortDate(deadlineMap[m]) : null;
                      const when =
                        status === "done"
                          ? `done ${shortDate(doneMap[m])}`
                          : status === "late"
                            ? `late, was due ${due}`
                            : due
                              ? `not yet, due ${due}`
                              : "not yet";
                      return (
                        // The name and date show at once on hover (a browser's own
                        // tooltip waits a second, and many people never see it).
                        <span key={m} className="group/pill relative inline-block py-1">
                          <span
                            role="img"
                            aria-label={`${MILESTONE_LABELS[m]}: ${when}`}
                            className={`block h-2.5 w-5 rounded-full ${
                              status === "done" ? "bg-emerald-500" : status === "late" ? "bg-amber-400" : "bg-slate-200"
                            }`}
                          />
                          <span className="pointer-events-none absolute bottom-full left-1/2 z-30 hidden -translate-x-1/2 whitespace-nowrap rounded-md bg-slate-900 px-2 py-1 text-xs font-medium text-white shadow group-hover/pill:block">
                            {MILESTONE_LABELS[m]} · {when}
                          </span>
                        </span>
                      );
                    })}
                  </span>
                </td>
                <td className="look-only whitespace-nowrap px-3 py-2">
                  {(() => {
                    const next = IA_MILESTONES.find((m) => !doneMap[m]);
                    const chip = "rounded-md border-[1.5px] px-2.5 py-0.5 text-[13px] font-bold";
                    if (!next) {
                      return <span className={`${chip} border-emerald-300 bg-emerald-100 text-emerald-800`}>All done</span>;
                    }
                    const late = statusOf(undefined, deadlineMap[next]) === "late";
                    return (
                      <span
                        className={`${chip} ${
                          late
                            ? "border-amber-300 bg-amber-100 text-amber-800"
                            : "border-slate-300 bg-slate-100 text-slate-700"
                        }`}
                      >
                        {MILESTONE_LABELS[next]}
                        {late ? " · late" : ""}
                      </span>
                    );
                  })()}
                </td>
                <td className="px-4 py-2">
                  <input
                    value={topics[student.id] ?? ""}
                    onChange={(e) =>
                      setTopics((prev) => ({ ...prev, [student.id]: e.target.value }))
                    }
                    placeholder="—"
                    className="w-56 rounded border border-slate-200 px-2 py-1 text-sm focus:border-slate-400"
                  />
                </td>
                <td className="whitespace-nowrap px-4 py-2">
                  {(() => {
                    const status = draftStatus(student.id);
                    if (!status) return null;
                    const tone = {
                      good: "text-emerald-700",
                      warn: "text-amber-700",
                      plain: "text-slate-600",
                      busy: "text-blue-700",
                      bad: "text-rose-700",
                    }[status.tone];
                    return <span className={`mr-3 text-xs font-medium ${tone}`}>{status.text}</span>;
                  })()}
                  {(() => {
                    const status = finalStatus(student.id);
                    if (!status) return null;
                    const tone = {
                      good: "text-emerald-700",
                      warn: "text-amber-700",
                      plain: "text-slate-600",
                      busy: "text-blue-700",
                      bad: "text-rose-700",
                    }[status.tone];
                    return <span className={`mr-3 text-xs font-medium ${tone}`}>{status.text}</span>;
                  })()}
                  <Link
                    href={`/ia/${student.id}`}
                    className="inline-block rounded-md border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                  >
                    Open →
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <button
        onClick={saveTopics}
        disabled={pending}
        className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
      >
        {pending ? "Saving…" : "Save topics"}
      </button>
    </div>
  );
}
