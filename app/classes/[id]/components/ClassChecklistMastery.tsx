"use client";

import Link from "next/link";
import { useState } from "react";
import type { ClassTargetRow } from "@/lib/students/class-target-levels";

type Counts = [number, number, number, number, number];

const LABEL = ["No marked work", "Not yet", "Getting there", "Confident", "Exam ready"] as const;
const FILL = ["", "bg-red-400", "bg-amber-400", "bg-emerald-500", "bg-indigo-400"] as const;

const TOPIC_NAMES: Record<string, string> = {
  "Topic 1": "Topic 1: Number and algebra",
  "Topic 2": "Topic 2: Functions",
  "Topic 3": "Topic 3: Geometry and trigonometry",
  "Topic 4": "Topic 4: Statistics and probability",
  "Topic 5": "Topic 5: Calculus",
};

function sum(rows: ClassTargetRow[]): Counts {
  const c: Counts = [0, 0, 0, 0, 0];
  for (const r of rows) for (let i = 0; i < 5; i++) c[i] += r.counts[i];
  return c;
}
const rated = (c: Counts) => c[1] + c[2] + c[3] + c[4];
const secure = (c: Counts) => c[3] + c[4];
const pctSecure = (c: Counts) => (rated(c) ? Math.round((secure(c) / rated(c)) * 100) : null);
const hasWork = (r: ClassTargetRow) => rated(r.counts) > 0;

/** A bar of how the students (or student-target pairs) sit across the levels. */
function Bar({ c, thin = false }: { c: Counts; thin?: boolean }) {
  const total = c.reduce((a, b) => a + b, 0);
  return (
    <div className={`flex overflow-hidden rounded-full bg-slate-100 ${thin ? "h-1.5" : "h-2.5"}`} aria-hidden="true">
      {[1, 2, 3, 4].map((l) =>
        c[l] ? <span key={l} className={FILL[l]} style={{ width: `${(c[l] / total) * 100}%` }} /> : null,
      )}
    </div>
  );
}

function groupBy(rows: ClassTargetRow[], key: (r: ClassTargetRow) => string): [string, ClassTargetRow[]][] {
  const m = new Map<string, ClassTargetRow[]>();
  for (const r of rows) m.set(key(r), [...(m.get(key(r)) ?? []), r]);
  return [...m];
}

function shortStatement(s: string): string {
  return s.replace(/^I can\s+/i, "").replace(/^./, (c) => c.toUpperCase()).replace(/\.$/, "");
}

/**
 * The AI SL checklist across a class: one strip for the whole class, the five
 * targets the most students have not secured, then topics (closed) that open into
 * subtopics and they into their targets, each target opening onto the students
 * still to secure it.
 */
export function ClassChecklistMastery({
  rows,
  focus,
  students,
}: {
  rows: ClassTargetRow[];
  focus: ClassTargetRow[];
  students: number;
}) {
  const [showAll, setShowAll] = useState(false);
  const all = sum(rows);
  const withWork = rows.filter(hasWork).length;
  const pct = pctSecure(all);

  return (
    <div className="space-y-4">
      <div className="look-stat look-keep flex flex-wrap items-center gap-x-6 gap-y-3 rounded-lg border border-slate-200 bg-white px-4 py-3">
        <div>
          <p className="text-3xl font-extrabold leading-none text-slate-900">
            {pct ?? "–"}%{" "}
            <span className="text-sm font-semibold text-slate-600">of rated targets secure</span>
          </p>
          <p className="mt-1 text-xs text-slate-600">
            {withWork} of {rows.length} targets with marked work · {students} students
          </p>
        </div>
        <div className="min-w-[16rem] flex-1">
          <Bar c={all} />
          <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-700">
            {[1, 2, 3, 4].map((l) => (
              <span key={l}>
                <span className={`mr-1 inline-block h-2 w-2 rounded-full ${FILL[l]}`} />
                {LABEL[l]} {all[l]}
              </span>
            ))}
            <span className="text-slate-500">No marked work {all[0]}</span>
          </p>
          <p className="mt-0.5 text-[11px] text-slate-500">Counts are student-and-target pairs.</p>
        </div>
      </div>

      {focus.length > 0 && (
        <div className="look-stat look-stat-warn look-keep rounded-lg border border-slate-200 bg-white px-4 py-3">
          <h3 className="text-xs font-extrabold uppercase tracking-wider text-slate-700">
            Class focus: least secure targets
          </h3>
          <ol className="mt-2 space-y-1.5">
            {focus.map((r) => (
              <li key={r.key} className="flex items-baseline gap-3 text-sm">
                <span className="w-16 shrink-0 font-mono text-xs text-slate-500">{r.key}</span>
                <span className="min-w-0 flex-1 text-slate-900">
                  {shortStatement(r.statement)}
                  {r.practice.length > 0 && (
                    <span className="text-xs text-slate-600"> · practise {r.practice.join(", ")}</span>
                  )}
                </span>
                <span className="shrink-0 whitespace-nowrap text-xs font-semibold text-slate-700">
                  {r.counts[1] + r.counts[2]} of {students} not secure
                </span>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div className="space-y-2.5">
        {groupBy(rows, (r) => r.sheet).map(([sheet, topicRows]) => {
          const c = sum(topicRows);
          const p = pctSecure(c);
          return (
            <details key={sheet} className="look-card group rounded-lg border border-slate-200 bg-white px-4 py-3">
              <summary className="grid cursor-pointer list-none grid-cols-[1rem_1fr] items-center gap-3 sm:grid-cols-[1rem_1fr_14rem_11rem] [&::-webkit-details-marker]:hidden">
                <span className="text-slate-500 transition-transform group-open:rotate-90">▶</span>
                <span className="font-bold text-slate-900">{TOPIC_NAMES[sheet] ?? sheet}</span>
                <span className="hidden sm:block">
                  <Bar c={c} />
                </span>
                <span className="text-right text-xs text-slate-600">
                  {p === null ? "no marked work" : `${p}% secure`} · {topicRows.filter(hasWork).length} of{" "}
                  {topicRows.length} marked
                </span>
              </summary>
              <div className="mt-2 sm:ml-7">
                {groupBy(topicRows, (r) => r.section).map(([section, subRows]) => (
                  <Subtopic key={section} section={section} rows={subRows} students={students} showAll={showAll} />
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
  section,
  rows,
  students,
  showAll,
}: {
  section: string;
  rows: ClassTargetRow[];
  students: number;
  showAll: boolean;
}) {
  const c = sum(rows);
  const p = pctSecure(c);
  const shown = showAll ? rows : rows.filter(hasWork);
  const hidden = rows.length - shown.length;
  return (
    <details className="group/sub border-t border-slate-200">
      <summary className="grid cursor-pointer list-none grid-cols-[1rem_4rem_1fr] items-center gap-2.5 py-2 text-sm sm:grid-cols-[1rem_4rem_1fr_9rem_7rem] [&::-webkit-details-marker]:hidden">
        <span className="text-slate-500 transition-transform group-open/sub:rotate-90">▶</span>
        <span className="font-mono text-xs text-slate-500">{section}</span>
        <span className="text-slate-900">{rows[0].subtopic}</span>
        <span className="hidden sm:block">{p !== null && <Bar c={c} thin />}</span>
        <span className={`text-right text-xs ${p === null ? "text-slate-400" : "text-slate-600"}`}>
          {p === null ? "no marked work" : `${p}% secure`}
        </span>
      </summary>
      <ul className="mb-2 ml-7">
        {shown.map((r) => (
          <Target key={r.key} row={r} students={students} />
        ))}
        {hidden > 0 && (
          <li className="border-t border-dashed border-slate-200 py-2 text-xs text-slate-500">
            {hidden === rows.length ? "No marked work on these targets yet" : `${hidden} more with no marked work yet`}{" "}
            (tick “Show targets with no marked work” below to see them)
          </li>
        )}
      </ul>
    </details>
  );
}

function Target({ row, students }: { row: ClassTargetRow; students: number }) {
  const work = hasWork(row);
  return (
    <li className="border-t border-dashed border-slate-200">
      <details className="group/t">
        <summary className="grid cursor-pointer list-none grid-cols-[4rem_1fr] items-center gap-3 py-2 sm:grid-cols-[4rem_1fr_8rem_11rem] [&::-webkit-details-marker]:hidden">
          <span className="font-mono text-xs text-slate-500">{row.key}</span>
          <span className="text-sm text-slate-900">
            {row.statement}
            {row.gdc && <span className="ml-1.5 rounded bg-slate-100 px-1 text-[11px] text-slate-600">GDC</span>}
          </span>
          <span className="hidden sm:block">{work && <Bar c={row.counts} thin />}</span>
          <span className="text-right text-xs text-slate-600">
            {work
              ? `${secure(row.counts)} of ${students} secure · ${Math.round((row.markShare ?? 0) * 100)}% of marks`
              : "no marked work"}
          </span>
        </summary>
        <div className="mb-3 ml-[4.75rem] space-y-1.5 text-xs">
          {row.notYet.length + row.gettingThere.length === 0 ? (
            <p className="text-slate-500">{work ? "Every student with marked work has secured it." : "No marked work yet."}</p>
          ) : (
            <>
              <Names label="Not yet" tone="border-red-200 bg-red-50 text-red-800" list={row.notYet} />
              <Names label="Getting there" tone="border-amber-200 bg-amber-50 text-amber-900" list={row.gettingThere} />
            </>
          )}
          {row.practice.length > 0 && <p className="text-slate-600">Practise: {row.practice.join(", ")}</p>}
        </div>
      </details>
    </li>
  );
}

function Names({ label, tone, list }: { label: string; tone: string; list: { studentId: number; name: string }[] }) {
  if (list.length === 0) return null;
  return (
    <p className="flex flex-wrap items-center gap-1.5">
      <span className="w-24 shrink-0 font-semibold text-slate-700">{label}</span>
      {list.map((s) => (
        <Link
          key={s.studentId}
          href={`/students/${s.studentId}`}
          className={`rounded border px-1.5 py-0.5 hover:underline ${tone}`}
        >
          {s.name}
        </Link>
      ))}
    </p>
  );
}
