import "server-only";

import { getLearningTarget, listGradings, listQuestions, listStudents } from "@/lib/db/queries";
import { TARGET_LIBRARY } from "@/lib/learning-targets/library";
import { listGradedSubmissions } from "@/lib/students/shared";
import { sumQuestionMarks, pickFinal } from "@/lib/submissions/dp-calc";
import type { AssessmentRow, DpGradingQuestion } from "@/lib/types";
import { effectivePointsLoose } from "@/lib/assessment/ai-default";

export type MasteryRow = {
  learningTargetId: number;
  name: string;
  /** Library code, or null for a target waiting for approval. */
  code: string | null;
  /** The target's unit on the library list; null when it is not on the list yet. */
  unit: string | null;
  earned: number;
  max: number;
  pct: number; // 0-100
  questionCount: number;
  assessmentTitles: string[];
  /** Distinct students represented (class-level view only). */
  studentCount?: number;
};

type Acc = Map<
  number,
  {
    earned: number;
    max: number;
    questionCount: number;
    assessmentTitles: Set<string>;
    studentIds: Set<number>;
  }
>;

/** Adds one student's graded work into a shared learning-target accumulator. */
function accumulateStudent(
  studentId: number,
  acc: Acc,
  include: (assessment: AssessmentRow) => boolean = () => true
): void {
  for (const { assessment, submission } of listGradedSubmissions(studentId)) {
    if (!include(assessment)) continue;
    const questionById = new Map(listQuestions(assessment.id).map((q) => [q.id, q]));
    for (const grading of listGradings(submission.id)) {
      const question = questionById.get(grading.question_id);
      if (!question || question.learning_target_id == null) continue;

      const entry = acc.get(question.learning_target_id) ?? {
        earned: 0,
        max: 0,
        questionCount: 0,
        assessmentTitles: new Set<string>(),
        studentIds: new Set<number>(),
      };
      // DP gradings store sub-part awards (no finalPoints/proposedPoints) — read the
      // capped final total; MYP gradings default to the conservative pass. Fall back to
      // 0 so a missing field can never poison the sum with NaN.
      const content = grading.content as Record<string, unknown>;
      entry.earned += Array.isArray(content.subparts)
        ? sumQuestionMarks(grading.content as unknown as DpGradingQuestion, question.dp_scheme, pickFinal)
        : effectivePointsLoose(content);
      entry.max += question.max_points;
      entry.questionCount += 1;
      entry.assessmentTitles.add(assessment.title);
      entry.studentIds.add(studentId);
      acc.set(question.learning_target_id, entry);
    }
  }
}

function buildRows(acc: Acc, includeStudentCount: boolean): MasteryRow[] {
  const rows: MasteryRow[] = [];
  for (const [learningTargetId, entry] of acc) {
    const target = getLearningTarget(learningTargetId);
    rows.push({
      learningTargetId,
      name: target?.name ?? `Target #${learningTargetId}`,
      code: target?.code ?? null,
      unit: target?.status === "library" ? target.unit : null,
      earned: entry.earned,
      max: entry.max,
      pct: entry.max > 0 ? (entry.earned / entry.max) * 100 : 0,
      questionCount: entry.questionCount,
      assessmentTitles: [...entry.assessmentTitles],
      ...(includeStudentCount ? { studentCount: entry.studentIds.size } : {}),
    });
  }
  rows.sort((a, b) => a.pct - b.pct || a.name.localeCompare(b.name));
  return rows;
}

/** Learning-target mastery across every student in a class (weakest first). */
export function computeClassMastery(classId: number): MasteryRow[] {
  const acc: Acc = new Map();
  for (const student of listStudents(classId)) accumulateStudent(student.id, acc);
  return buildRows(acc, true);
}

/**
 * Learning-target mastery across ALL graded submissions of this student:
 * per learning target, sum(points earned)/sum(max points) over every
 * question tagged with it, regardless of which assessment it came from.
 * Sorted weakest first — this is the scannable core of the profile page.
 */
export function computeMastery(studentId: number): MasteryRow[] {
  const acc: Acc = new Map();
  accumulateStudent(studentId, acc);
  return buildRows(acc, false);
}

export type UnitMastery = {
  /** The targets' unit on the library list; null: targets not on the list yet. */
  unit: string | null;
  assessmentTitles: string[];
  rows: MasteryRow[];
};

/** Library order of units ("Equality models: lines…" before "…sequences"), so groups read as taught. */
const UNIT_ORDER = new Map<string, number>();
for (const t of TARGET_LIBRARY) if (!UNIT_ORDER.has(t.unit)) UNIT_ORDER.set(t.unit, UNIT_ORDER.size);

/**
 * Splits mastery rows into one group per unit of the target list. Each target
 * belongs to one unit, so a unit's mastery only ever counts that unit's
 * questions, whichever paper they were on. Units in teaching order; targets not
 * on the list yet last.
 */
function groupByUnit(rows: MasteryRow[]): UnitMastery[] {
  const groups = new Map<string | null, MasteryRow[]>();
  for (const row of rows) groups.set(row.unit, [...(groups.get(row.unit) ?? []), row]);
  const order = (unit: string | null) => (unit === null ? Infinity : UNIT_ORDER.get(unit) ?? 1e6);
  return [...groups.entries()]
    .sort(([a], [b]) => order(a) - order(b) || String(a).localeCompare(String(b)))
    .map(([unit, unitRows]) => ({
      unit,
      assessmentTitles: [...new Set(unitRows.flatMap((r) => r.assessmentTitles))],
      rows: unitRows,
    }));
}

/** One student's learning-target mastery, one unit at a time. */
export function computeMasteryByUnit(studentId: number): UnitMastery[] {
  return groupByUnit(computeMastery(studentId));
}

export type ClassUnitMastery = UnitMastery & {
  earned: number;
  max: number;
  /** Whole-unit share of marks across the class, 0-100. */
  pct: number;
};

/** The class view of mastery, one unit at a time, with a whole-unit total for the collapsed summary. */
export function computeClassMasteryByUnit(classId: number): ClassUnitMastery[] {
  return groupByUnit(computeClassMastery(classId)).map((g) => {
    const earned = g.rows.reduce((sum, r) => sum + r.earned, 0);
    const max = g.rows.reduce((sum, r) => sum + r.max, 0);
    return { ...g, earned, max, pct: max > 0 ? (earned / max) * 100 : 0 };
  });
}
