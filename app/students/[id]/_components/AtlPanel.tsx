import type { AtlStanding, SelfDirection } from "@/lib/atl/history";
import { ATL_BY_CLUSTER, ATL_CLUSTERS, ATL_LEVELS, BEST_FIT_MIN, atlLevelIndex } from "@/lib/atl/rubric";
import { AtlAddObservation, AtlDecision, AtlRemoveObservation } from "./AtlControls";

/** The four rungs, with the one they are on filled. SVG so it survives printing. */
function AtlScale({ level }: { level: string }) {
  const index = ATL_LEVELS.indexOf(level as (typeof ATL_LEVELS)[number]);
  return (
    <svg viewBox="0 0 84 8" className="h-2 w-28 text-blue-600" role="img" aria-label={level}>
      {ATL_LEVELS.map((_, i) => (
        <rect
          key={i}
          x={i * 21}
          y={0}
          width={18}
          height={8}
          rx={2}
          fill="currentColor"
          fillOpacity={i < index ? 0.3 : i === index ? 1 : 0}
          stroke={i > index ? "currentColor" : "none"}
          strokeOpacity={0.4}
        />
      ))}
    </svg>
  );
}

const TREND: Record<string, string> = { up: "↑", down: "↓", same: "→" };
const SOURCE_WORD = { paper: "", teacher: "you", student: "student" } as const;

/**
 * The school reports ONE Self-Direction level per class, as a best fit across the
 * evidence: never an average, never one task. So the level leads, as the app's
 * suggestion with what it rests on and the teacher's decision beside it, and the
 * five skills follow as the evidence.
 */
export function AtlPanel({
  studentId,
  standings,
  selfDirection,
}: {
  studentId: number;
  standings: AtlStanding[];
  selfDirection: SelfDirection;
}) {
  const { fit, decision, evidenced } = selfDirection;
  const missing = ATL_CLUSTERS.filter((c) => !evidenced.includes(c));
  return (
    <div className="space-y-3">
      <article className="look-keep rounded-lg border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-3">
          <h3 className="font-sans text-base font-semibold">Self-Direction level</h3>
          <AtlDecision studentId={studentId} decided={decision?.level ?? null} suggested={fit.level} />
        </div>
        <p className="mt-2 text-sm text-slate-700">
          {fit.level ? (
            <>
              Best fit from the last {fit.used} observations: <span className="font-semibold">{fit.level}</span>{" "}
              <span className="text-slate-500">
                (
                {ATL_LEVELS.filter((l) => fit.counts[l] > 0)
                  .map((l) => `${fit.counts[l]} ${l}`)
                  .join(", ")}
                ; Self-Management counts twice)
              </span>
            </>
          ) : (
            <>
              Not enough to suggest a level yet: {fit.used} observation{fit.used === 1 ? "" : "s"}, and a best fit needs at
              least {BEST_FIT_MIN}.
            </>
          )}
        </p>
        {decision && (
          <p className="mt-1 text-xs text-slate-500">
            You decided {decision.level} on {decision.decided_at}.
            {fit.level && fit.level !== decision.level ? ` The evidence since points to ${fit.level}.` : ""}
          </p>
        )}
        {fit.risk && (
          <p className="mt-2 rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            The recent observations keep landing on Dependent. This is the Level 1 pattern the school asks to be
            flagged for the counselors.
          </p>
        )}
        {missing.length > 0 && (
          <p className="mt-2 text-xs text-slate-500">
            No evidence yet for: {missing.join(", ")}.
            {missing.some((c) => !ATL_BY_CLUSTER[c].evidencedByWrittenWork)
              ? " Research and Social cannot be seen on a marked paper, so they need your own observation."
              : ""}
          </p>
        )}
        <AtlAddObservation studentId={studentId} />
      </article>

      {standings.length === 0 && (
        <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-5 text-sm text-slate-600">
          Nothing yet. Each approved report adds what the paper showed, and you can add what you see yourself above.
        </p>
      )}

      {standings.map((standing) => {
        const skill = ATL_BY_CLUSTER[standing.cluster];
        const current = standing.current;
        return (
          <article key={standing.cluster} className="break-inside-avoid rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <h3 className="font-sans text-base font-semibold">{standing.cluster}</h3>
                <p className="mt-0.5 text-sm text-slate-600">{skill.scope}</p>
              </div>
              {current && (
                <div className="flex items-center gap-3">
                  <AtlScale level={current} />
                  <span className="text-sm font-semibold">
                    {current}
                    {standing.trend && standing.trend !== "same" && (
                      <span className={standing.trend === "up" ? "ml-1 text-blue-700" : "ml-1 text-amber-700"}>
                        {TREND[standing.trend]}
                      </span>
                    )}
                  </span>
                </div>
              )}
            </div>

            {current && (
              <p className="mt-3 text-[15px] leading-relaxed">
                {skill.iCan[current]}
                <span className="ml-2 text-xs text-slate-500">(what the latest observation points to)</span>
              </p>
            )}
            {standing.self && (
              <p className="mt-2 text-sm text-slate-700">
                <span className="font-medium">Their own rating: </span>
                {standing.self}
                {current && standing.self !== current
                  ? atlLevelIndex(standing.self) > atlLevelIndex(current)
                    ? " (higher than the evidence)"
                    : " (lower than the evidence)"
                  : ""}
              </p>
            )}

            {/* The evidence is written for her and may be blunt, so it stays shut
                until she opens it. */}
            <details className="mt-3">
              <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-slate-600">
                {standing.observations.length} observation
                {standing.observations.length === 1 ? "" : "s"}
              </summary>
              <ul className="mt-2 space-y-2">
                {[...standing.observations].reverse().map((o, i) => (
                  <li key={i} className="text-sm">
                    <span className="font-medium">{o.level}</span>
                    <span className="text-slate-500">
                      {" "}
                      · {o.assessmentTitle}
                      {o.date && o.source !== "paper" ? `, ${o.date}` : ""}
                    </span>
                    {SOURCE_WORD[o.source] && o.id != null && <AtlRemoveObservation studentId={studentId} id={o.id} />}
                    {o.evidence && <span className="block text-slate-600">{o.evidence}</span>}
                  </li>
                ))}
              </ul>
            </details>

            {current && atlLevelIndex(current) < ATL_LEVELS.length - 1 && (
              <p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-700">
                <span className="font-medium">Next: </span>
                {skill.descriptors[ATL_LEVELS[atlLevelIndex(current) + 1]][0]}
              </p>
            )}
          </article>
        );
      })}
    </div>
  );
}
