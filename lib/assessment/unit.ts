import "server-only";

import { listClassPlanEntries } from "@/lib/db/queries";
import type { AssessmentRow } from "@/lib/types";

export type AssessmentUnit = {
  unit: string | null;
  /** "set": the teacher's own word. "plan": read from the class plan by date. */
  source: "set" | "plan" | null;
};

/**
 * The unit a task belongs to. The teacher's own word wins; otherwise it is the
 * unit of the class-plan lesson running on the task's date. That is only a
 * guess, and a wrong one for a retest sat after its unit has moved on, which is
 * why it can always be set by hand.
 */
export function unitOfAssessment(
  assessment: Pick<AssessmentRow, "unit" | "class_id" | "date">
): AssessmentUnit {
  const set = assessment.unit?.trim();
  if (set) return { unit: set, source: "set" };
  if (assessment.class_id == null || !assessment.date) return { unit: null, source: null };

  let best: { unit: string; start: string } | null = null;
  for (const entry of listClassPlanEntries(assessment.class_id)) {
    const unit = entry.unit?.trim();
    if (!unit || entry.date > assessment.date) continue;
    if ((entry.end_date ?? entry.date) < assessment.date) continue;
    // Overlapping spans (a unit running alongside another): the one that began last.
    if (!best || entry.date >= best.start) best = { unit, start: entry.date };
  }
  return best ? { unit: best.unit, source: "plan" } : { unit: null, source: null };
}

/** The units a class's plan names, in the order they start: suggestions for the unit field. */
export function listClassUnits(classId: number): string[] {
  const seen: string[] = [];
  for (const entry of listClassPlanEntries(classId)) {
    const unit = entry.unit?.trim();
    if (unit && !seen.includes(unit)) seen.push(unit);
  }
  return seen;
}
