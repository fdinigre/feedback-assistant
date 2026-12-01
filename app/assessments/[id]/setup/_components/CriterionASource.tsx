"use client";

import { SubmitButton } from "@/app/_components/SubmitButton";
import { setCriterionASource } from "@/lib/assessment/actions";

/**
 * Where Criterion A's level comes from for this task: points per question added
 * up against level thresholds, or a judgement against the rubric descriptors, as
 * the other criteria get. Not every subject marks A by points.
 */
export function CriterionASource({
  assessmentId,
  byDescriptors,
  criterionName,
}: {
  assessmentId: number;
  byDescriptors: boolean;
  criterionName: string;
}) {
  const action = setCriterionASource.bind(null, assessmentId);
  const chosen = "rounded-md border border-slate-900 bg-slate-900 px-3 py-1.5 text-xs font-medium text-white";
  const other =
    "rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100";
  return (
    <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm text-slate-700">
      <p className="font-medium text-slate-900">
        How is Criterion A ({criterionName}) marked in this task?
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        <form action={action}>
          <input type="hidden" name="source" value="points" />
          <SubmitButton pendingLabel="Saving…" className={byDescriptors ? other : chosen}>
            {byDescriptors ? "By points" : "By points ✓"}
          </SubmitButton>
        </form>
        <form action={action}>
          <input type="hidden" name="source" value="descriptors" />
          <SubmitButton pendingLabel="Saving…" className={byDescriptors ? chosen : other}>
            {byDescriptors ? "Against the rubric ✓" : "Against the rubric"}
          </SubmitButton>
        </form>
      </div>
      <p className="mt-2 text-xs text-slate-600">
        {byDescriptors
          ? "The level is judged against the Criterion A descriptors below, like the other criteria. No level thresholds are needed. Questions can still carry points, which the AI uses as evidence."
          : "Each question carries points and a level band; the level follows from the points and the thresholds you set below."}
      </p>
    </div>
  );
}
