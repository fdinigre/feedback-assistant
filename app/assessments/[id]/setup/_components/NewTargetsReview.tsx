import { SubmitButton } from "@/app/_components/SubmitButton";
import Link from "next/link";

import { unitOfAssessment } from "@/lib/assessment/unit";
import { getAppSetting, listLearningTargets, listProposedTargetsForAssessment } from "@/lib/db/queries";
import { COURSES, courseName } from "@/lib/learning-targets/library";
import { targetCourseOfAssessment } from "@/lib/learning-targets/prompt";
import type { AssessmentRow } from "@/lib/types";
import { reviewAssessmentTargetsAction } from "../review-targets-action";

/**
 * The learning targets this paper brought that are not on the list yet, reviewed
 * together: one unit for the lot (as the paper printed it, or the assessment's
 * unit), each wording editable, and any of them mergeable into a target already
 * on the list. One click adds the set.
 */
export function NewTargetsReview({ assessment }: { assessment: AssessmentRow }) {
  const proposed = listProposedTargetsForAssessment(assessment.id);
  if (proposed.length === 0) return null;

  const library = listLearningTargets(assessment.grade).filter((t) => t.status === "library");
  const units = [...new Set(library.map((t) => t.unit).filter((u): u is string => !!u))];
  const unit = proposed.find((t) => t.unit)?.unit ?? unitOfAssessment(assessment).unit ?? "";
  const course = courseName(targetCourseOfAssessment(assessment) ?? proposed.find((t) => t.course)?.course);
  const builtIn = getAppSetting("builtin_target_library") === "on";
  const courses = [
    ...new Set([
      ...(builtIn ? COURSES.filter((c) => c.grade === assessment.grade).map((c) => c.label) : []),
      ...library.map((t) => courseName(t.course)).filter(Boolean),
    ]),
  ];

  return (
    <section className="look-panel mt-8 rounded-lg border border-amber-300 bg-amber-50/60 p-5">
      <h2 className="text-lg font-semibold text-slate-900">
        New learning targets from this paper ({proposed.length})
      </h2>
      <p className="mt-1 max-w-[68ch] text-sm text-slate-700">
        These are not on your list yet. Check the wording and the unit, merge any that is a target you already
        have, then add the set. Until then the questions are marked as usual, but their mastery sits under
        &ldquo;Not on the target list yet&rdquo;.
      </p>
      <form action={reviewAssessmentTargetsAction.bind(null, assessment.id)} className="mt-4 space-y-4">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm">
            <span className="mb-1 block font-medium text-slate-700">Unit</span>
            <input
              name="unit"
              list="review-units"
              defaultValue={unit}
              required
              className="w-72 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
            />
            <datalist id="review-units">
              {units.map((u) => (
                <option key={u} value={u} />
              ))}
            </datalist>
          </label>
          <label className="text-sm">
            <span className="mb-1 block font-medium text-slate-700">Course</span>
            <input
              name="course"
              list="review-courses"
              defaultValue={course || courses[0] || ""}
              required
              className="w-56 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm"
            />
            <datalist id="review-courses">
              {courses.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </label>
        </div>
        <ul className="space-y-3">
          {proposed.map((t) => (
            <li key={t.id} className="rounded-md border border-slate-200 bg-white p-3">
              <input type="hidden" name="target_id" value={t.id} />
              <p className="text-xs text-slate-500">
                Question{t.questions.length === 1 ? "" : "s"} {t.questions.join(", ")}
              </p>
              <input
                name={`name_${t.id}`}
                defaultValue={t.name}
                aria-label="Target wording"
                className="mt-1 w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
              <select
                name={`merge_${t.id}`}
                defaultValue=""
                aria-label="Merge into an existing target"
                className="mt-2 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-700"
              >
                <option value="">Add as a new target</option>
                {units.map((u) => (
                  <optgroup key={u} label={`Same as a target in ${u}`}>
                    {library
                      .filter((l) => l.unit === u)
                      .map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.code} {l.name}
                        </option>
                      ))}
                  </optgroup>
                ))}
              </select>
            </li>
          ))}
        </ul>
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton pendingLabel="Working…" className="rounded-md bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-700">
            Add these to the list
          </SubmitButton>
          <Link href="/targets/library" className="text-sm text-slate-600 underline underline-offset-2">
            See the whole list
          </Link>
        </div>
      </form>
    </section>
  );
}
