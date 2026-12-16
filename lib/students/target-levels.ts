import "server-only";

import { getDb } from "@/lib/db/index";
import { getClass, getLearningTarget, getStudent, listGradings, listQuestions } from "@/lib/db/queries";
import { courseOfClass } from "@/lib/learning-targets/library";
import { AI_SL_CHECKLIST, AI_SL_FEEDS, type ChecklistRow } from "@/lib/learning-targets/ai-sl-checklist";
import {
  computeLevel,
  effectiveLevel,
  type ComputedLevel,
  type TargetEvidence,
  type TargetLevel,
} from "@/lib/learning-targets/levels";
import { listGradedSubmissions } from "@/lib/students/shared";
import { sumQuestionMarks, pickFinal } from "@/lib/submissions/dp-calc";
import { effectivePointsLoose } from "@/lib/assessment/ai-default";
import type { DpGradingQuestion } from "@/lib/types";

/** How much a question on a wider, older target says about each checklist row it covers. */
export const COVERING_WEIGHT = 0.5;

export type ChecklistLevel = ChecklistRow & {
  computed: ComputedLevel;
  /** The teacher's own level, when she has set one. */
  override: TargetLevel | null;
  /** The one that counts: hers, else the computed one. */
  level: TargetLevel;
};

/** Whether the student is in an IB Math AI SL class, so the checklist applies. */
export function isAiSlStudent(studentId: number): boolean {
  const student = getStudent(studentId);
  return !!student && courseOfClass(getClass(student.class_id)) === "ai-sl";
}

/** Every marked question the student has answered, by the library code of its target. */
export function evidenceByCode(studentId: number): { byCode: Map<string, TargetEvidence[]>; asOf: string | null } {
  const byCode = new Map<string, TargetEvidence[]>();
  const codeOf = new Map<number, string | null>();
  let asOf: string | null = null;
  for (const { assessment, submission } of listGradedSubmissions(studentId)) {
    const questions = new Map(listQuestions(assessment.id).map((q) => [q.id, q]));
    const date = (assessment.date ?? assessment.created_at ?? "").slice(0, 10) || null;
    for (const grading of listGradings(submission.id)) {
      const question = questions.get(grading.question_id);
      if (!question || question.learning_target_id == null) continue;
      if (!codeOf.has(question.learning_target_id)) {
        codeOf.set(question.learning_target_id, getLearningTarget(question.learning_target_id)?.code ?? null);
      }
      const code = codeOf.get(question.learning_target_id);
      if (!code) continue;
      const content = grading.content as Record<string, unknown>;
      const earned = Array.isArray(content.subparts)
        ? sumQuestionMarks(grading.content as unknown as DpGradingQuestion, question.dp_scheme, pickFinal)
        : effectivePointsLoose(content);
      byCode.set(code, [
        ...(byCode.get(code) ?? []),
        { earned, max: question.max_points, date, assessment: assessment.title },
      ]);
      if (date && (!asOf || date > asOf)) asOf = date;
    }
  }
  return { byCode, asOf };
}

/** Checklist row key -> the older wider targets whose questions count towards it. */
const COVERED_BY = new Map<string, string[]>();
for (const [code, keys] of Object.entries(AI_SL_FEEDS)) {
  for (const key of keys) COVERED_BY.set(key, [...(COVERED_BY.get(key) ?? []), code]);
}

/** The evidence for one checklist row: its own questions, then those of wider targets that cover it. */
export function rowEvidence(row: ChecklistRow, byCode: Map<string, TargetEvidence[]>): TargetEvidence[] {
  return [
    ...(byCode.get(row.code) ?? []),
    ...(COVERED_BY.get(row.key) ?? []).flatMap((code) =>
      (byCode.get(code) ?? []).map((e) => ({ ...e, weight: COVERING_WEIGHT }))
    ),
  ];
}

export function listTargetOverrides(studentId: number): Map<string, TargetLevel> {
  const rows = getDb()
    .prepare("SELECT target_code, level FROM student_target_levels WHERE student_id = ?")
    .all(studentId) as { target_code: string; level: TargetLevel }[];
  return new Map(rows.map((r) => [r.target_code, r.level]));
}

/** Sets (1-4) or clears (null) the teacher's own level for a student on a target. */
export function setTargetOverride(studentId: number, code: string, level: TargetLevel | null): void {
  const db = getDb();
  if (!level) {
    db.prepare("DELETE FROM student_target_levels WHERE student_id = ? AND target_code = ?").run(studentId, code);
    return;
  }
  db.prepare(
    `INSERT INTO student_target_levels (student_id, target_code, level) VALUES (?, ?, ?)
     ON CONFLICT (student_id, target_code) DO UPDATE SET level = excluded.level, updated_at = datetime('now')`
  ).run(studentId, code, level);
}

/** The student's level on every row of the AI SL checklist, in checklist order. */
export function studentChecklistLevels(studentId: number): { rows: ChecklistLevel[]; asOf: string | null } {
  const { byCode, asOf } = evidenceByCode(studentId);
  const overrides = listTargetOverrides(studentId);
  const rows = AI_SL_CHECKLIST.map((row) => {
    const computed = computeLevel(rowEvidence(row, byCode), { asOf });
    const override = overrides.get(row.code) ?? null;
    return { ...row, computed, override, level: effectiveLevel(computed.level, override) };
  });
  return { rows, asOf };
}

/**
 * The rows a student has secured and the ones they have not yet, for slips and
 * report comments: only rows with evidence or a level the teacher set, weakest
 * first for the missed ones.
 */
export function securedAndMissed(rows: ChecklistLevel[]): { secured: ChecklistLevel[]; missed: ChecklistLevel[] } {
  const rated = rows.filter((r) => r.level > 0);
  return {
    secured: rated.filter((r) => r.level >= 3),
    missed: rated
      .filter((r) => r.level <= 2)
      .sort((a, b) => a.level - b.level || (a.computed.share ?? 1) - (b.computed.share ?? 1)),
  };
}

/** Past-paper questions for a row: its own, or else its subtopic's (a few). */
export function practiceCodes(row: ChecklistRow, limit = 4): string[] {
  if (row.pastPapers.length) return row.pastPapers.slice(0, limit);
  const section = AI_SL_CHECKLIST.filter((r) => r.section === row.section).flatMap((r) => r.pastPapers);
  return [...new Set(section)].slice(0, limit);
}

/** The note the export writes in "Notes / what to review" for a row still to secure. */
export function reviewNote(row: ChecklistLevel): string {
  if (row.level === 0 || row.level >= 3) return "";
  const parts: string[] = [];
  const codes = practiceCodes(row);
  if (codes.length) parts.push(`Practise: ${codes.join(", ")}`);
  if (row.computed.max > 0) {
    parts.push(`Marks so far: ${round(row.computed.earned)}/${round(row.computed.max)} (${row.computed.assessments.join(", ")})`);
  }
  return parts.join(". ");
}

function round(n: number): number {
  return Math.round(n * 10) / 10;
}

/** A checklist statement as a skill to name in prose: "I can find the mean." -> "find the mean". */
export function skillPhrase(statement: string): string {
  return statement.replace(/^I can\s+/i, "").replace(/[.\s]+$/, "");
}

/**
 * The AI SL checklist targets a student has secured and the weakest ones still
 * to secure (by the levels on their page: the teacher's own where she set one),
 * as skills to name in a slip or a report comment. Empty for any other student.
 */
export function checklistHighlights(studentId: number, limit = 6): { secured: string[]; missed: string[] } {
  if (!isAiSlStudent(studentId)) return { secured: [], missed: [] };
  const { secured, missed } = securedAndMissed(studentChecklistLevels(studentId).rows);
  const phrase = (r: ChecklistLevel) => `${skillPhrase(r.statement)} (${r.subtopic})`;
  return {
    secured: [...secured]
      .sort((a, b) => b.level - a.level || (b.computed.share ?? 0) - (a.computed.share ?? 0))
      .slice(0, limit)
      .map(phrase),
    missed: missed.slice(0, limit).map(phrase),
  };
}

/** The same, as a block for the feedback-slip prompt; "" when there is nothing to say. */
export function checklistPromptBlock(studentId: number): string {
  const { secured, missed } = checklistHighlights(studentId);
  if (secured.length === 0 && missed.length === 0) return "";
  const list = (items: string[]) => (items.length ? items.map((i) => `- ${i}`).join("\n") : "(none yet)");
  return `\n\nAI SL LEARNING TARGETS CHECKLIST, across all the student's marked work so far (the teacher's levels):
Secured (Confident or Exam ready):
${list(secured)}
Not yet secured (weakest first):
${list(missed)}
Where it fits, name one target the student has secured and one still to secure, as a skill in plain words (not as an "I can" statement and not with a level), so the feedback links to the checklist the student keeps.`;
}
