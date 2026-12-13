import Link from "next/link";
import { listAssessments } from "@/lib/db/queries";
import { computeAtlHistory, computeSelfDirection } from "@/lib/atl/history";
import { getAtlTaskFocus } from "@/lib/atl/task-focus";
import { ATL_CLUSTERS, ATL_LEVELS, type AtlCluster } from "@/lib/atl/rubric";
import type { StudentRow } from "@/lib/types";

const SHORT: Record<string, string> = { Dependent: "1", Developing: "2", Independent: "3", "Self-Directed": "4" };

/**
 * The class against the school's Self-Direction expectations: which of the five
 * skills have evidence (the four touchpoints have to cover all five), the one level
 * per student — the app's best-fit suggestion and the teacher's decision — and who
 * shows the Level 1 pattern the school asks to be flagged.
 */
export function ClassAtl({ classId, students }: { classId: number; students: StudentRow[] }) {
  const rows = students.map((student) => {
    const standings = computeAtlHistory(student.id);
    return { student, standings, sd: computeSelfDirection(student.id) };
  });
  const foregrounded = new Map<AtlCluster, string[]>();
  for (const a of listAssessments()) {
    if (a.class_id !== classId) continue;
    const focus = getAtlTaskFocus(a.id);
    if (focus) foregrounded.set(focus.cluster, [...(foregrounded.get(focus.cluster) ?? []), a.title]);
  }
  const withEvidence = (c: AtlCluster) => rows.filter((r) => r.sd.evidenced.includes(c)).length;
  const flagged = rows.filter((r) => r.sd.fit.risk);
  const decided = rows.filter((r) => r.sd.decision).length;

  return (
    <div className="space-y-4">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
              <th className="py-1 pr-4 font-medium">Skill</th>
              <th className="py-1 pr-4 font-medium">Students with evidence</th>
              <th className="py-1 font-medium">Tasks that foreground it</th>
            </tr>
          </thead>
          <tbody>
            {ATL_CLUSTERS.map((c) => {
              const n = withEvidence(c);
              const tasks = foregrounded.get(c) ?? [];
              return (
                <tr key={c} className="border-t border-slate-100">
                  <td className="py-1.5 pr-4 font-medium text-slate-800">{c}</td>
                  <td className={`py-1.5 pr-4 ${n === 0 ? "text-amber-700" : "text-slate-700"}`}>
                    {n} of {rows.length}
                    {n === 0 ? " — no evidence yet" : ""}
                  </td>
                  <td className="py-1.5 text-slate-600">{tasks.length ? tasks.join(", ") : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {flagged.length > 0 && (
        <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Level 1 pattern (recent observations keep landing on Dependent):{" "}
          {flagged.map((r, i) => (
            <span key={r.student.id}>
              {i > 0 ? ", " : ""}
              <Link href={`/students/${r.student.id}`} className="font-medium underline underline-offset-2">
                {r.student.name}
              </Link>
            </span>
          ))}
          . The school asks for these to be flagged for the counselors.
        </p>
      )}

      <details>
        <summary className="cursor-pointer text-sm font-medium text-slate-700">
          Self-Direction level by student ({decided} of {rows.length} decided)
        </summary>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="py-1 pr-4 font-medium">Student</th>
                <th className="py-1 pr-4 font-medium">Your decision</th>
                <th className="py-1 pr-4 font-medium">Best-fit suggestion</th>
                {ATL_CLUSTERS.map((c) => (
                  <th key={c} className="py-1 pr-3 font-medium" title={c}>
                    {c === "Self-Management" ? "Self-Mgmt" : c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map(({ student, standings, sd }) => (
                <tr key={student.id} className="border-t border-slate-100">
                  <td className="py-1.5 pr-4">
                    <Link href={`/students/${student.id}`} className="underline underline-offset-2">
                      {student.name}
                    </Link>
                  </td>
                  <td className="py-1.5 pr-4 font-medium">{sd.decision ? `${SHORT[sd.decision.level]} – ${sd.decision.level}` : "—"}</td>
                  <td className="py-1.5 pr-4 text-slate-700">
                    {sd.fit.level ? `${SHORT[sd.fit.level]} – ${sd.fit.level}` : `not enough yet (${sd.fit.used})`}
                  </td>
                  {ATL_CLUSTERS.map((c) => {
                    const level = standings.find((s) => s.cluster === c)?.current;
                    return (
                      <td key={c} className="py-1.5 pr-3 tabular-nums text-slate-600" title={level ?? "No evidence"}>
                        {level ? SHORT[level] : "·"}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-slate-500">
          {ATL_LEVELS.map((l, i) => `${i + 1} = ${l}`).join(", ")}. Under each skill: what the latest observation points
          to. The suggestion is the level most of the recent observations point to, with Self-Management counted twice;
          it is never an average. You decide on each student&rsquo;s page.
        </p>
      </details>
    </div>
  );
}
