"use server";

import { revalidatePath } from "next/cache";
import { approveLearningTarget, getAssessment, getLearningTarget, mergeLearningTarget } from "@/lib/db/queries";
import { parseCourse } from "@/lib/learning-targets/library";

/**
 * Saves the review of one paper's new learning targets in one go: each is either
 * added to the list under the shared unit (wording as edited) or merged into a
 * target already on it.
 */
export async function reviewAssessmentTargetsAction(assessmentId: number, formData: FormData): Promise<void> {
  const assessment = getAssessment(assessmentId);
  if (!assessment) return;
  const unit = String(formData.get("unit") ?? "").trim().slice(0, 120);
  const course = parseCourse(formData.get("course"));
  const ids = formData.getAll("target_id").map(Number).filter((n) => Number.isInteger(n) && n > 0);

  for (const id of ids) {
    const target = getLearningTarget(id);
    if (!target || target.status !== "proposed") continue;
    const into = Number(formData.get(`merge_${id}`));
    if (Number.isInteger(into) && into > 0) {
      mergeLearningTarget(id, into);
      continue;
    }
    if (!unit || !course) continue;
    const name = String(formData.get(`name_${id}`) ?? target.name).trim().slice(0, 240);
    approveLearningTarget(id, { name: name || target.name, course, unit });
  }

  revalidatePath(`/assessments/${assessmentId}/setup`);
  revalidatePath("/targets/library");
}
