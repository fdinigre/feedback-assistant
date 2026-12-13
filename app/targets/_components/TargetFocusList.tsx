"use client";

import { useMemo, useState } from "react";
import { LookStats } from "@/app/_components/LookStats";
import {
  COUNT_CHIP_AMBER,
  COUNT_CHIP_BLUE,
  COUNT_CHIP_GREY,
  COUNT_CHIP_RED,
  COUNT_CHIP_TEAL,
} from "@/app/students/_components/CommonMistakes";

export type FocusRow = {
  id: string;
  statement: string;
  skillName: string;
  provisional: boolean;
  mistakes: number;
  tasks: string[];
  lastSeen: string;
  activeNow: number;
  students: { id: number; name: string; mistakes: number; tasks: number; activeNow: boolean }[];
  notes: { studentName: string; assessmentTitle: string; quote: string }[];
};

const DEFAULT_PICKED = 5;

type SortKey = "pressing" | "students" | "mistakes" | "tasks" | "skill";

const SORTS: { key: SortKey; label: string; single?: boolean }[] = [
  { key: "pressing", label: "Most pressing (still on the latest paper)" },
  { key: "students", label: "Most students affected", single: false },
  { key: "mistakes", label: "Most mistakes" },
  { key: "tasks", label: "Seen on the most tasks" },
  { key: "skill", label: "By skill, A–Z" },
];

/**
 * The targets to focus on, most pressing first. Tick the ones to teach and
 * generate a review task from them; every row opens to the students and the
 * marking notes behind its count, so the number can always be checked.
 */
export function TargetFocusList({
  rows,
  single,
  classId,
  studentId,
  scopeLabel,
}: {
  rows: FocusRow[];
  /** One student: counts are tasks, not students. */
  single: boolean;
  classId: number | null;
  studentId: number | null;
  scopeLabel: string;
}) {
  const [picked, setPicked] = useState<Set<string>>(
    () => new Set(rows.filter((r) => r.activeNow > 0).slice(0, DEFAULT_PICKED).map((r) => r.id))
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<string | null>(null);
  const [dropped, setDropped] = useState(0);
  const [copied, setCopied] = useState(false);
  const [perTarget, setPerTarget] = useState(4);
  const [extra, setExtra] = useState("");

  const pickedCount = useMemo(() => rows.filter((r) => picked.has(r.id)).length, [rows, picked]);

  const [sort, setSort] = useState<SortKey>("pressing");
  const [skill, setSkill] = useState("");
  const [onlyActive, setOnlyActive] = useState(false);
  const [query, setQuery] = useState("");
  const skills = useMemo(() => [...new Set(rows.map((r) => r.skillName))].sort(), [rows]);

  // The list as shown: filtered, then sorted. Ties keep the "most pressing" order.
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const rank = new Map(rows.map((r, i) => [r.id, i]));
    const filtered = rows.filter(
      (r) =>
        (!skill || r.skillName === skill) &&
        (!onlyActive || r.activeNow > 0) &&
        (!q ||
          r.statement.toLowerCase().includes(q) ||
          r.students.some((s) => s.name.toLowerCase().includes(q)) ||
          r.notes.some((n) => n.quote.toLowerCase().includes(q)))
    );
    const by: Record<SortKey, (a: FocusRow, b: FocusRow) => number> = {
      pressing: () => 0,
      students: (a, b) => b.students.length - a.students.length,
      mistakes: (a, b) => b.mistakes - a.mistakes,
      tasks: (a, b) => b.tasks.length - a.tasks.length,
      skill: (a, b) => a.skillName.localeCompare(b.skillName),
    };
    return [...filtered].sort((a, b) => by[sort](a, b) || rank.get(a.id)! - rank.get(b.id)!);
  }, [rows, sort, skill, onlyActive, query]);

  function setMany(ids: string[], on: boolean) {
    setPicked((p) => {
      const next = new Set(p);
      for (const id of ids) {
        if (on) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }

  function toggle(id: string) {
    setPicked((p) => {
      const next = new Set(p);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function writePrompt() {
    setLoading(true);
    setError(null);
    setCopied(false);
    try {
      const res = await fetch("/api/targets/review-prompt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetIds: rows.filter((r) => picked.has(r.id)).map((r) => r.id),
          classId,
          studentId,
          questionsPerTarget: perTarget,
          extra,
        }),
      });
      const body = (await res.json()) as { prompt: string; dropped: number } | { error: string };
      if (!res.ok || "error" in body) throw new Error("error" in body ? body.error : `Request failed (${res.status})`);
      setPrompt(body.prompt);
      setDropped(body.dropped);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not write the prompt.");
    } finally {
      setLoading(false);
    }
  }

  async function copyPrompt() {
    if (!prompt) return;
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
    } catch {
      setError("Could not copy automatically: click in the box, select all, and copy.");
    }
  }

  if (rows.length === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-600">
        No mistakes are matched to a target for {scopeLabel} yet. Papers appear here once they have been
        through &ldquo;Sort the mistakes&rdquo; and their mistakes are matched to targets.
      </p>
    );
  }

  return (
    <div className="look-targets space-y-6">
      <LookStats
        className="look-targets-wide"
        stats={[
          {
            label: "Targets found",
            value: String(rows.length),
            note: `showing ${shown.length} of ${rows.length}`,
            tone: "navy",
          },
          {
            label: "Still on the latest paper",
            value: String(rows.filter((r) => r.activeNow > 0).length),
            note: "targets not yet behind them",
            tone: "amber",
          },
          {
            label: "Ticked to teach",
            value: String(pickedCount),
            note: pickedCount === 0 ? "tick some below" : "ready for a review task",
            tone: "teal",
          },
        ]}
      />
      <div className="look-task look-keep space-y-3 rounded-lg border border-slate-200 bg-white p-4">
        <p className="text-sm text-slate-600">
          Tick the targets to teach, then write a prompt for a review task. Copy it into Claude or Gemini: it
          asks for a printable worksheet with worked examples, proper notation and an answer key. No student
          names are in it.
        </p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block text-xs font-medium text-slate-600">Questions per target</span>
            <select
              value={perTarget}
              onChange={(e) => setPerTarget(Number(e.target.value))}
              className="rounded-md border border-slate-300 bg-white px-2 py-1.5"
            >
              {[3, 4, 5, 6].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="min-w-[16rem] flex-1 text-sm">
            <span className="mb-1 block text-xs font-medium text-slate-600">Anything to add (optional)</span>
            <input
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
              placeholder="e.g. No calculator. About 30 minutes. Use contexts from the banking unit."
              className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5"
            />
          </label>
          <button
            onClick={writePrompt}
            disabled={loading || pickedCount === 0}
            className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
          >
            {loading
              ? "Writing the prompt..."
              : `Write review-task prompt (${pickedCount} target${pickedCount === 1 ? "" : "s"})`}
          </button>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        {prompt && (
          <div className="space-y-2">
            {dropped > 0 && (
              <p className="text-xs text-amber-700">
                Only the first 8 ticked targets are in the prompt ({dropped} left out): a longer worksheet is
                better split in two.
              </p>
            )}
            <textarea
              readOnly
              value={prompt}
              onFocus={(e) => e.currentTarget.select()}
              rows={12}
              aria-label="Review task prompt"
              className="w-full rounded-md border border-slate-300 bg-slate-50 p-3 font-mono text-xs leading-relaxed"
            />
            <div className="flex flex-wrap items-center gap-3">
              <button
                onClick={copyPrompt}
                className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700"
              >
                {copied ? "Copied" : "Copy prompt"}
              </button>
              <span className="text-xs text-slate-500">
                Change the ticks or options and write it again to update it.
              </span>
            </div>
          </div>
        )}
      </div>

      <div className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3 text-sm print:hidden">
        <label>
          <span className="mb-1 block text-xs font-medium text-slate-600">Sort by</span>
          <select
            value={sort}
            onChange={(e) => setSort(e.target.value as SortKey)}
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5"
          >
            {SORTS.filter((s) => !(single && s.single === false)).map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span className="mb-1 block text-xs font-medium text-slate-600">Skill</span>
          <select
            value={skill}
            onChange={(e) => setSkill(e.target.value)}
            className="rounded-md border border-slate-300 bg-white px-2 py-1.5"
          >
            <option value="">All skills</option>
            {skills.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-[12rem] flex-1">
          <span className="mb-1 block text-xs font-medium text-slate-600">Search</span>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Words in a target, a note, or a student's name"
            className="w-full rounded-md border border-slate-300 bg-white px-2 py-1.5"
          />
        </label>
        <label className="flex items-center gap-2 pb-1.5">
          <input type="checkbox" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} />
          <span className="text-slate-700">Only still on the latest paper</span>
        </label>
        <div className="flex w-full flex-wrap items-center gap-3 text-xs text-slate-600">
          <span>
            Showing {shown.length} of {rows.length} targets
          </span>
          <button
            type="button"
            onClick={() => setMany(shown.map((r) => r.id), true)}
            className="underline underline-offset-2 hover:text-slate-900"
          >
            Tick all shown
          </button>
          <button
            type="button"
            onClick={() => setPicked(new Set())}
            className="underline underline-offset-2 hover:text-slate-900"
          >
            Clear ticks
          </button>
        </div>
      </div>

      {shown.length === 0 && (
        <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600 print:hidden">
          No target matches these filters.
        </p>
      )}

      <ol className="space-y-3 print:hidden">
        {shown.map((r, i) => (
          <li key={r.id} className="rounded-lg border border-slate-200 bg-white p-4">
            <div className="flex items-start gap-3">
              <input
                type="checkbox"
                checked={picked.has(r.id)}
                onChange={() => toggle(r.id)}
                aria-label={`Include in review task: ${r.statement}`}
                className="mt-1 h-4 w-4 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <p className="text-[15px] font-medium leading-snug">
                  <span className="mr-2 text-slate-400">{i + 1}.</span>
                  {r.statement}
                  {r.provisional && (
                    <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-xs font-normal text-slate-600">
                      few examples yet
                    </span>
                  )}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {r.skillName} · {r.mistakes} mistake{r.mistakes === 1 ? "" : "s"} on {r.tasks.length} task
                  {r.tasks.length === 1 ? "" : "s"}
                  <span className="look-hide"> ({r.tasks.join(", ")})</span>
                </p>
                <p className="look-hide mt-1 text-xs font-medium">
                  {single ? (
                    r.activeNow > 0 ? (
                      <span className="text-amber-700">On the latest paper</span>
                    ) : (
                      <span className="text-emerald-700">
                        ✓ Not on the latest paper — last seen in {r.lastSeen}
                      </span>
                    )
                  ) : (
                    <span className={r.activeNow > 0 ? "text-amber-700" : "text-emerald-700"}>
                      {r.students.length} student{r.students.length === 1 ? "" : "s"} affected ·{" "}
                      {r.activeNow} still on their latest paper
                    </span>
                  )}
                </p>

                {!single && (
                  <details className="mt-2">
                    <summary className="cursor-pointer text-xs text-slate-500">Which students</summary>
                    <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-700">
                      {r.students.map((s) => (
                        <li key={s.id}>
                          <a
                            href={`/targets?student=${s.id}`}
                            className="underline decoration-slate-300 underline-offset-2 hover:decoration-slate-500"
                          >
                            {s.name}
                          </a>{" "}
                          <span className="text-slate-500">
                            {s.mistakes}× on {s.tasks} task{s.tasks === 1 ? "" : "s"}
                            {s.activeNow ? ", latest paper" : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                <details className="mt-1">
                  <summary className="cursor-pointer text-xs text-slate-500">What the marking said</summary>
                  <ul className="mt-1 space-y-1">
                    {r.notes.map((n, k) => (
                      <li key={k} className="text-xs italic text-slate-600">
                        &ldquo;{n.quote}&rdquo;{" "}
                        <span className="not-italic text-slate-400">
                          — {single ? n.assessmentTitle : `${n.studentName}, ${n.assessmentTitle}`}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              </div>
              {/* New look: the counts as chips at the end of the row. */}
              <div className="look-only flex shrink-0 flex-col items-end gap-1.5">
                {single ? (
                  r.activeNow > 0 ? (
                    <span className={COUNT_CHIP_AMBER}>On the latest paper</span>
                  ) : (
                    <span className={COUNT_CHIP_TEAL}>Not on the latest paper</span>
                  )
                ) : (
                  <>
                    <span className={COUNT_CHIP_BLUE}>
                      {r.students.length} student{r.students.length === 1 ? "" : "s"}
                    </span>
                    <span
                      className={
                        r.activeNow === 0
                          ? COUNT_CHIP_TEAL
                          : r.activeNow * 2 > r.students.length
                            ? COUNT_CHIP_RED
                            : COUNT_CHIP_AMBER
                      }
                    >
                      {r.activeNow} still on latest
                    </span>
                  </>
                )}
                <span className={COUNT_CHIP_GREY}>
                  {r.mistakes} mistake{r.mistakes === 1 ? "" : "s"}
                </span>
              </div>
            </div>
          </li>
        ))}
      </ol>

    </div>
  );
}

