"use client";

import { useState, useTransition } from "react";
import { LEVELS, type TargetLevel } from "@/lib/learning-targets/levels";
import { setTargetLevelAction } from "../actions";

/** What the panel needs of one checklist row (kept small: it crosses to the browser). */
export type ChecklistPanelRow = {
  key: string;
  code: string;
  section: string;
  subtopic: string;
  sheet: string;
  statement: string;
  gdc: boolean;
  /** Weighted share of marks, 0-1, or null with no marked work: orders the weakest. */
  share: number | null;
  /** A few past-paper questions to practise it. */
  practice: string[];
  computed: TargetLevel;
  override: TargetLevel | null;
  level: TargetLevel;
  /** "10/19 marks · Pre mocks, Calculus Quiz", or "" with no marked work. */
  evidence: string;
  /** Marks from a wider, older target that covers this row: all of them, some, or none (null). */
  viaWider: "all" | "some" | null;
};

const BADGE: Record<TargetLevel, string> = {
  0: "border-slate-200 bg-slate-50 text-slate-500",
  1: "border-red-200 bg-red-50 text-red-800",
  2: "border-amber-200 bg-amber-50 text-amber-900",
  3: "border-emerald-200 bg-emerald-50 text-emerald-800",
  4: "border-indigo-200 bg-indigo-50 text-indigo-800",
};

/** The fill of each level in the bars. */
const FILL: Record<1 | 2 | 3 | 4, string> = {
  1: "bg-red-400",
  2: "bg-amber-400",
  3: "bg-emerald-500",
  4: "bg-indigo-400",
};

const TOPIC_NAMES: Record<string, string> = {
  "Topic 1": "Topic 1: Number and algebra",
  "Topic 2": "Topic 2: Functions",
  "Topic 3": "Topic 3: Geometry and trigonometry",
  "Topic 4": "Topic 4: Statistics and probability",
  "Topic 5": "Topic 5: Calculus",
};

function counts(rows: ChecklistPanelRow[]) {
  const by = [0, 0, 0, 0, 0];
  for (const r of rows) by[r.level]++;
  return { by, rated: rows.length - by[0], secure: by[3] + by[4], total: rows.length };
}

/** One bar for a set of targets: a stretch per level, as a share of all of them. */
function LevelBar({ rows, thin = false }: { rows: ChecklistPanelRow[]; thin?: boolean }) {
  const { by, total } = counts(rows);
  return (
    <div
      className={`flex overflow-hidden rounded-full bg-slate-100 ${thin ? "h-1.5" : "h-2.5"}`}
      aria-hidden="true"
    >
      {([1, 2, 3, 4] as const).map((l) =>
        by[l] ? <span key={l} className={FILL[l]} style={{ width: `${(by[l] / total) * 100}%` }} /> : null,
      )}
    </div>
  );
}

function Chip({ row }: { row: ChecklistPanelRow }) {
  return (
    <span className={`shrink-0 whitespace-nowrap rounded border px-2 py-0.5 text-xs font-medium ${BADGE[row.level]}`}>
      {LEVELS[row.level].label}
      {row.override !== null && " (yours)"}
    </span>
  );
}

function groupBy<K>(rows: ChecklistPanelRow[], key: (r: ChecklistPanelRow) => K): [K, ChecklistPanelRow[]][] {
  const m = new Map<K, ChecklistPanelRow[]>();
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
  return [...m];
}

/**
 * The AI SL checklist for one student, kept short: a summary strip, the five
 * weakest targets, then topics (closed) that open into subtopics, which open into
 * their targets. Targets with no marked work stay out of sight unless asked for.
 */
export function ChecklistPanel({
  studentId,
  rows,
  exportHref,
}: {
  studentId: number;
  rows: ChecklistPanelRow[];
  exportHref: string;
}) {
  const [showAll, setShowAll] = useState(false);
  const all = counts(rows);
  const weakest = rows
    .filter((r) => r.level === 1 || r.level === 2)
    .sort((a, b) => a.level - b.level || (a.share ?? 1) - (b.share ?? 1))
    .slice(0, 5);

  return (
    <div className="space-y-4">
      <div className="look-stat look-keep flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div>
          <p className="text-3xl font-extrabold leading-none text-slate-900">
            {all.secure} <span className="text-sm font-semibold text-slate-600">of {all.total} secure</span>
          </p>
          <p className="mt-1 text-xs text-slate-600">{all.rated} targets with marked work</p>
        </div>
        <div className="min-w-[16rem] flex-1">
          <LevelBar rows={rows} />
          <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-700">
            {([1, 2, 3, 4] as const).map((l) => (
              <span key={l}>
                <span className={`mr-1 inline-block h-2 w-2 rounded-full ${FILL[l]}`} />
                {LEVELS[l].label} {all.by[l]}
              </span>
            ))}
            <span className="text-slate-500">No marked work {all.by[0]}</span>
          </p>
        </div>
        <a
          href={exportHref}
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
        >
          Download checklist (.xlsx)
        </a>
      </div>

      {weakest.length > 0 && (
        <div className="look-stat look-stat-warn look-keep rounded-lg border border-slate-200 bg-white px-4 py-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">Weakest targets to work on</h3>
          <ol className="mt-2 space-y-1.5">
            {weakest.map((r) => (
              <li key={r.key} className="flex items-baseline gap-3 text-sm">
                <span className="w-16 shrink-0 font-mono text-xs text-slate-500">{r.key}</span>
                <span className="min-w-0 flex-1 text-slate-900">
                  {r.statement.replace(/^I can\s+/i, "").replace(/^./, (c) => c.toUpperCase()).replace(/\.$/, "")}
                  {r.practice.length > 0 && (
                    <span className="text-xs text-slate-600"> · practise {r.practice.join(", ")}</span>
                  )}
                </span>
                <Chip row={r} />
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="space-y-2.5">
        {groupBy(rows, (r) => r.sheet).map(([sheet, topicRows]) => {
          const c = counts(topicRows);
          return (
            <details key={sheet} className="look-card group rounded-lg border border-slate-200 bg-white px-4 py-3">
              <summary className="grid cursor-pointer list-none grid-cols-[1rem_1fr] items-center gap-3 sm:grid-cols-[1rem_1fr_14rem_10rem] [&::-webkit-details-marker]:hidden">
                <span className="text-slate-500 transition-transform group-open:rotate-90">▶</span>
                <span className="font-bold text-slate-900">{TOPIC_NAMES[sheet] ?? sheet}</span>
                <span className="hidden sm:block">
                  <LevelBar rows={topicRows} />
                </span>
                <span className="text-right text-xs text-slate-600">
                  {c.secure} of {c.total} secure · {c.rated} rated
                </span>
              </summary>
              <div className="mt-2 sm:ml-7">
                {groupBy(topicRows, (r) => r.section).map(([section, subRows]) => (
                  <Subtopic key={section} studentId={studentId} section={section} rows={subRows} showAll={showAll} />
                ))}
              </div>
            </details>
          );
        })}
      </div>

      <label className="flex items-center gap-1.5 text-xs text-slate-600">
        <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
        Show targets with no marked work
      </label>
    </div>
  );
}

function Subtopic({
  studentId,
  section,
  rows,
  showAll,
}: {
  studentId: number;
  section: string;
  rows: ChecklistPanelRow[];
  showAll: boolean;
}) {
  const c = counts(rows);
  const shown = showAll ? rows : rows.filter((r) => r.level > 0);
  const hidden = rows.length - shown.length;
  return (
    <details className="group/sub border-t border-slate-200">
      <summary className="grid cursor-pointer list-none grid-cols-[1rem_4rem_1fr] items-center gap-2.5 py-2 text-sm sm:grid-cols-[1rem_4rem_1fr_9rem_7rem] [&::-webkit-details-marker]:hidden">
        <span className="text-slate-500 transition-transform group-open/sub:rotate-90">▶</span>
        <span className="font-mono text-xs text-slate-500">{section}</span>
        <span className="text-slate-900">{rows[0].subtopic}</span>
        <span className="hidden sm:block">{c.rated > 0 && <LevelBar rows={rows} thin />}</span>
        <span className={`text-right text-xs ${c.rated ? "text-slate-600" : "text-slate-400"}`}>
          {c.rated ? `${c.secure} of ${c.total} secure` : "no marked work"}
        </span>
      </summary>
      <ul className="mb-2 ml-7">
        {shown.map((r) => (
          <Row key={r.key} studentId={studentId} row={r} />
        ))}
        {hidden > 0 && (
          <li className="border-t border-dashed border-slate-200 py-2 text-xs text-slate-500">
            {hidden === rows.length ? "No marked work on these targets yet" : `${hidden} more with no marked work yet`}
            {" "}(tick “Show targets with no marked work” below to see them)
          </li>
        )}
      </ul>
    </details>
  );
}

function Row({ studentId, row }: { studentId: number; row: ChecklistPanelRow }) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <li className="flex flex-wrap items-start gap-3 border-t border-dashed border-slate-200 py-2">
      <span className="w-16 shrink-0 pt-0.5 font-mono text-xs text-slate-500" title={`${row.code} in the target library`}>
        {row.key}
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm text-slate-900">
          {row.statement}
          {row.gdc && <span className="ml-1.5 rounded bg-slate-100 px-1 text-[11px] text-slate-600">GDC</span>}
        </p>
        <p className="mt-0.5 text-xs text-slate-500">
          {row.evidence || "No marked work yet."}
          {row.viaWider === "all" && " · from questions on a wider target"}
          {row.viaWider === "some" && " · partly from questions on a wider target"}
          {row.override !== null && ` · worked out: ${LEVELS[row.computed].label}`}
        </p>
        {error && <p className="text-xs text-red-700">{error}</p>}
      </div>
      <Chip row={row} />
      <select
        aria-label={`Your level for ${row.key}`}
        disabled={pending}
        value={row.override ?? 0}
        onChange={(e) => {
          const level = Number(e.target.value);
          start(async () => {
            const result = await setTargetLevelAction(studentId, row.code, level);
            setError(result.error);
          });
        }}
        className="shrink-0 rounded-md border border-slate-300 bg-white px-1.5 py-1 text-xs"
      >
        <option value={0}>Auto ({LEVELS[row.computed].label})</option>
        {LEVELS.slice(1).map((l) => (
          <option key={l.value} value={l.value}>
            {l.label}
          </option>
        ))}
      </select>
    </li>
  );
}
