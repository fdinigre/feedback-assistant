import type { AssessmentType } from "@/lib/types";

/**
 * Which of the AI's two passes stands until the teacher decides.
 *
 * MYP tests (anything that isn't a project) default to the PROPOSED pass, for the
 * question marks and the criterion levels alike. Criterion A is arithmetic on the
 * marks, so marks and level must come from the same pass: a conservative mark set
 * next to a proposed level would disagree, and the first saved edit would recompute
 * the level from the conservative marks.
 *
 * Projects keep the conservative pass as their default (no change).
 *
 * The other pass is never thrown away — it stays on screen as a second opinion.
 */
export function defaultsToProposed(
  assessment: { assessment_type?: AssessmentType | null } | null | undefined
): boolean {
  return assessment?.assessment_type !== "project";
}

type LevelPasses = { level_proposed: number; level_conservative: number; level_final: number | null };

/** The AI's level that stands in until the teacher sets one. */
export function aiDefaultLevel(
  level: LevelPasses,
  assessment: { assessment_type?: AssessmentType | null } | null | undefined
): number {
  return defaultsToProposed(assessment) ? level.level_proposed : level.level_conservative;
}

/** The AI pass that is NOT the default — shown as the second opinion. */
export function aiOtherLevel(
  level: LevelPasses,
  assessment: { assessment_type?: AssessmentType | null } | null | undefined
): number {
  return defaultsToProposed(assessment) ? level.level_conservative : level.level_proposed;
}

/** The level on record: the teacher's, else the AI default. */
export function effectiveLevel(
  level: LevelPasses,
  assessment: { assessment_type?: AssessmentType | null } | null | undefined
): number {
  return level.level_final ?? aiDefaultLevel(level, assessment);
}

type PointPasses = { proposedPoints: number; conservativePoints: number; finalPoints: number | null };

/**
 * The mark on record for an MYP test question: the teacher's, else the proposed
 * pass. (Per-question point gradings only exist on MYP tests.)
 */
export function effectivePoints(grading: PointPasses): number {
  return grading.finalPoints ?? grading.proposedPoints;
}

/** Same, for loosely typed grading content read straight from JSON. */
export function effectivePointsLoose(content: Record<string, unknown>): number {
  return (
    (content.finalPoints as number | null | undefined) ??
    (content.proposedPoints as number | undefined) ??
    (content.conservativePoints as number | undefined) ??
    0
  );
}
