import Link from "next/link";

import { MasteryList } from "@/app/students/[id]/_components/MasteryList";
import type { ClassUnitMastery } from "@/lib/students/mastery";
import type { TargetTrends } from "@/lib/targets/trends";

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

function pctColor(pct: number): string {
  if (pct < 40) return "text-red-700";
  if (pct < 70) return "text-amber-700";
  return "text-emerald-700";
}

const SUMMARY =
  "flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-x-4 gap-y-1 p-4 [&::-webkit-details-marker]:hidden";

/**
 * Class mastery in two kinds of group, each folded shut with its headline on
 * the fold: prior knowledge (the fixed "I can" targets the marking notes were
 * matched to, counted by students) and one group per unit (that unit's own
 * learning targets, by share of marks).
 */
export function ClassMasteryGroups({
  classId,
  prior,
  units,
  priorOnly = false,
}: {
  classId: number;
  /** Prior knowledge alone: the units are shown another way (the AI SL checklist). */
  priorOnly?: boolean;
  /** Mathematics only: the earlier-years maths targets. Left out for other subjects. */
  prior?: TargetTrends | null;
  units: ClassUnitMastery[];
}) {
  const sorted = prior?.studentsSorted ?? 0;
  // A student counts as a habit for a target when it is on two or more of their tasks.
  const habits = (prior?.rows ?? []).map((t) => ({ ...t, habit: t.students.filter((s) => s.tasks >= 2).length }));

  return (
    <div className="space-y-3">
      {prior && (
      <details className="group rounded-lg border border-slate-200 bg-white">
        <summary className={SUMMARY}>
          <span className="text-sm font-semibold text-slate-900">
            <span className="mr-1 inline-block w-3 text-slate-400 transition-transform group-open:rotate-90">›</span>
            Prior knowledge
          </span>
          <span className="text-xs text-slate-600">
            {sorted === 0
              ? "No papers sorted yet"
              : `${plural(prior.rows.length, "target")} · ${plural(
                  habits.filter((t) => t.habit > 0).length,
                  "target"
                )} a habit for someone`}
          </span>
        </summary>
        <div className="border-t border-slate-100 p-4">
          {prior.rows.length === 0 ? (
            <p className="text-sm text-slate-600">No prior-knowledge target has cost marks on the sorted papers.</p>
          ) : (
            <>
              <p className="mb-3 text-xs text-slate-500">
                Students who slipped on each target, out of {sorted} with sorted papers; &ldquo;habit&rdquo; is on two
                or more of their tasks. Most students first.
              </p>
              <ul className="space-y-2">
                {habits.map((t) => (
                  <li key={t.id} className="rounded border border-slate-100 p-3">
                    <div className="flex items-baseline justify-between gap-4">
                      <span className="text-sm font-medium text-slate-900">{t.statement}</span>
                      <span className="shrink-0 text-sm tabular-nums text-slate-600">
                        {t.students.length} of {sorted}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-100">
                      <div
                        className="h-full bg-sky-500"
                        style={{ width: `${sorted ? (t.students.length / sorted) * 100 : 0}%` }}
                      />
                    </div>
                    <p className="mt-1.5 text-xs text-slate-500">
                      {t.skillName} · {plural(t.habit, "student")} with it as a habit · {t.activeNow} on their
                      latest paper · {t.assessmentTitles.join(", ")}
                    </p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs">
                <Link href={`/targets?class=${classId}`} className="underline underline-offset-2">
                  Pick focus targets and make a review task
                </Link>
              </p>
            </>
          )}
        </div>
      </details>
      )}

      {units.map((u) => (
        <details key={u.unit ?? "none"} className="group rounded-lg border border-slate-200 bg-white">
          <summary className={SUMMARY}>
            <span className="text-sm font-semibold text-slate-900">
              <span className="mr-1 inline-block w-3 text-slate-400 transition-transform group-open:rotate-90">›</span>
              {u.unit ?? "Not on the target list yet"}
            </span>
            <span className="text-xs text-slate-600">
              <span className={`font-semibold tabular-nums ${pctColor(u.pct)}`}>{u.pct.toFixed(0)}%</span> of marks ·{" "}
              {plural(u.rows.length, "target")} · weakest: {u.rows[0].name}
            </span>
          </summary>
          <div className="border-t border-slate-100 p-4">
            <p className="mb-3 text-xs text-slate-500">{u.assessmentTitles.join(", ")}</p>
            <MasteryList rows={u.rows} />
          </div>
        </details>
      ))}
      {units.length === 0 && !priorOnly && <MasteryList rows={[]} />}
    </div>
  );
}
