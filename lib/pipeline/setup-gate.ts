import "server-only";

import { computeCompleteness } from "@/lib/assessment/completeness";
import { getSubmission } from "@/lib/db/queries";

export type SetupBlock = {
  /** One sentence the teacher can act on. */
  error: string;
  missing: string[];
  assessmentId: number;
  setupIncomplete: true;
};

/**
 * Marking needs the whole setup: the key or rubric it marks against, the thresholds
 * that turn points into levels, the name mask. Until now nothing stopped a run on a
 * half-set-up assessment — it failed part-way, or marked against nothing. This is the
 * check the marking routes make first, so the teacher is told what is missing and
 * where to fix it instead.
 *
 * Returns null when the submission's assessment is ready (or the submission does not
 * exist — the pipeline reports that itself).
 */
export function setupBlockFor(submissionId: number): SetupBlock | null {
  const submission = getSubmission(submissionId);
  if (!submission) return null;
  const { ready, missing } = computeCompleteness(submission.assessment_id);
  if (ready) return null;
  return {
    error: `Setup is not finished, so this cannot be marked yet. Still missing: ${missing.join(" ")} Open Setup to complete it.`,
    missing,
    assessmentId: submission.assessment_id,
    setupIncomplete: true,
  };
}
