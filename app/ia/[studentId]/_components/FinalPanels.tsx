"use client";

import type { IaFinalMarks, IaFollowUpPoint } from "@/lib/types";

// Two panels of the finals process that are for the teacher only: what became of
// the draft feedback, and the mathematics rechecked on the final. Neither is in
// the moderator copy, and neither is shown to the student.

const FOLLOW_STATUS: Record<IaFollowUpPoint["status"], { word: string; cls: string }> = {
  fixed: { word: "Fixed", cls: "bg-emerald-100 text-emerald-800" },
  partly: { word: "Partly", cls: "bg-amber-100 text-amber-800" },
  not_fixed: { word: "Not fixed", cls: "bg-rose-100 text-rose-800" },
  unclear: { word: "Unclear", cls: "bg-slate-100 text-slate-700" },
};
const FOLLOW_VERDICT = {
  same: { word: "Draft level looks the same", cls: "text-slate-700" },
  higher: { word: "Looks higher than the draft", cls: "text-emerald-700" },
  lower: { word: "Looks lower than the draft", cls: "text-rose-700" },
} as const;

/** What became of the draft feedback, criterion by criterion, to decide whether each draft level stands. */
export function FinalFollowUp({ marks, nameOf }: { marks: IaFinalMarks; nameOf: (key: string) => string }) {
  const f = marks.followUp;
  if (!f && !marks.followUpError) return null;
  if (!f) {
    return (
      <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
        The follow-up on the draft feedback could not be made ({marks.followUpError}). The marks below were made
        without it.
      </p>
    );
  }
  const count = (s: IaFollowUpPoint["status"]) => f.points.filter((p) => p.status === s).length;
  const groups = [...f.criteria.map((c) => c.criterion), ...(f.points.some((p) => p.criterion === "M") ? ["M"] : [])];
  return (
    <details className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm" open>
      <summary className="cursor-pointer font-semibold text-slate-800">
        What was done about the draft feedback{" "}
        <span className="font-normal text-slate-600">
          — {count("fixed")} fixed, {count("partly")} partly, {count("not_fixed")} not fixed
          {count("unclear") > 0 ? `, ${count("unclear")} unclear` : ""} · only for you
        </span>
      </summary>
      <div className="mt-3 space-y-4">
        {groups.map((key) => {
          const verdict = f.criteria.find((c) => c.criterion === key);
          const points = f.points.filter((p) => p.criterion === key);
          const now = marks.criteria.find((c) => c.criterion === key);
          return (
            <div key={key}>
              <p className="font-medium text-slate-800">
                {key === "M" ? "From the math check on the draft" : `${key} · ${nameOf(key)}`}
                {verdict && (
                  <span className="ml-2 font-normal text-slate-600">
                    draft {verdict.draftLevel}
                    {now ? ` → proposed ${now.proposed}` : ""} ·{" "}
                    <span className={`font-medium ${FOLLOW_VERDICT[verdict.verdict].cls}`}>
                      {FOLLOW_VERDICT[verdict.verdict].word}
                    </span>
                  </span>
                )}
              </p>
              {verdict?.why && <p className="mt-0.5 text-slate-700">{verdict.why}</p>}
              {points.length === 0 ? (
                <p className="mt-1 text-xs text-slate-500">The draft feedback raised nothing to fix here.</p>
              ) : (
                <ul className="mt-1 space-y-1.5">
                  {points.map((p, i) => (
                    <li key={i} className="flex gap-2">
                      <span
                        className={`h-fit shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${FOLLOW_STATUS[p.status].cls}`}
                      >
                        {FOLLOW_STATUS[p.status].word}
                      </span>
                      <span>
                        <span className="text-slate-600">{p.point}</span>
                        <span className="block text-slate-800">
                          {p.note}
                          {p.where ? ` (${p.where})` : ""}
                        </span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </details>
  );
}

/** The mathematics rechecked on the final: what is still wrong, for the teacher's eyes when marking. */
export function FinalMathRecheck({ marks }: { marks: IaFinalMarks }) {
  const check = marks.mathCheck;
  if (!check && !marks.mathCheckError) return null;
  if (!check) {
    return (
      <p className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
        The mathematics could not be rechecked ({marks.mathCheckError}). The marks below were made without the recheck.
      </p>
    );
  }
  const findings = (check.findings ?? []).filter((x) => !x.dismissed);
  return (
    <details className="rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
      <summary className="cursor-pointer font-semibold text-slate-800">
        Math recheck on the final{" "}
        <span className="font-normal text-slate-600">
          — {findings.length === 0 ? "no problems found" : `${findings.length} problem${findings.length === 1 ? "" : "s"} found`}
          {check.usedPageImages ? "" : " (text only: the pages could not be used)"} · only for you
        </span>
      </summary>
      {findings.length > 0 && (
        <ul className="mt-3 space-y-2">
          {findings.map((x, i) => (
            <li key={i}>
              <span className="font-medium text-slate-800">
                {x.location} · {x.severity}
              </span>
              <span className="block text-slate-600">&ldquo;{x.quote}&rdquo;</span>
              <span className="block text-slate-800">{x.teacherNote}</span>
            </li>
          ))}
        </ul>
      )}
      {(check.uncheckable ?? []).length > 0 && (
        <div className="mt-3">
          <p className="font-medium text-slate-700">Could not be verified</p>
          <ul className="ml-4 list-disc text-slate-600">
            {check.uncheckable.map((u, i) => (
              <li key={i}>{u}</li>
            ))}
          </ul>
        </div>
      )}
    </details>
  );
}
