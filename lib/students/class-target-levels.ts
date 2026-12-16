import "server-only";

import { listStudentsShown } from "@/lib/db/queries";
import { AI_SL_CHECKLIST } from "@/lib/learning-targets/ai-sl-checklist";
import type { TargetLevel } from "@/lib/learning-targets/levels";
import { practiceCodes, studentChecklistLevels } from "./target-levels";

/** One student's standing on one checklist target, as the class page needs it. */
export type StudentTargetLevel = {
  studentId: number;
  name: string;
  level: TargetLevel;
  earned: number;
  max: number;
};

/** One checklist target across a class. */
export type ClassTargetRow = {
  key: string;
  code: string;
  section: string;
  subtopic: string;
  sheet: string;
  statement: string;
  gdc: boolean;
  practice: string[];
  /** Students at each level, index 0 (no marked work) to 4 (Exam ready). */
  counts: [number, number, number, number, number];
  /** Share of all marks the class earned on it, 0-1, or null with none marked. */
  markShare: number | null;
  /** Students not yet secure (Not yet, then Getting there), for the list under the target. */
  notYet: { studentId: number; name: string }[];
  gettingThere: { studentId: number; name: string }[];
};

/**
 * The class's standing on each checklist target, from every student's levels:
 * the ones on their page, so a level the teacher set for a student counts here too.
 */
export function summariseClassTargets(
  rows: { key: string; code: string; section: string; subtopic: string; sheet: string; statement: string; gdc: boolean; practice: string[] }[],
  byStudent: { studentId: number; name: string; levels: Map<string, { level: TargetLevel; earned: number; max: number }> }[],
): ClassTargetRow[] {
  return rows.map((row) => {
    const counts: ClassTargetRow["counts"] = [0, 0, 0, 0, 0];
    let earned = 0;
    let max = 0;
    const notYet: ClassTargetRow["notYet"] = [];
    const gettingThere: ClassTargetRow["gettingThere"] = [];
    for (const s of byStudent) {
      const l = s.levels.get(row.key);
      const level = l?.level ?? 0;
      counts[level]++;
      earned += l?.earned ?? 0;
      max += l?.max ?? 0;
      if (level === 1) notYet.push({ studentId: s.studentId, name: s.name });
      if (level === 2) gettingThere.push({ studentId: s.studentId, name: s.name });
    }
    return { ...row, counts, markShare: max > 0 ? earned / max : null, notYet, gettingThere };
  });
}

/** The five targets the most students have not secured, among those with marked work. */
export function classFocus(rows: ClassTargetRow[], limit = 5): ClassTargetRow[] {
  return rows
    .filter((r) => r.counts[1] + r.counts[2] > 0)
    .sort(
      (a, b) =>
        b.counts[1] + b.counts[2] - (a.counts[1] + a.counts[2]) ||
        b.counts[1] - a.counts[1] ||
        (a.markShare ?? 1) - (b.markShare ?? 1),
    )
    .slice(0, limit);
}

/** Every checklist target for an AI SL class, with names as the app shows them. */
export function classChecklistLevels(classId: number): { rows: ClassTargetRow[]; students: number } {
  const students = listStudentsShown(classId);
  const byStudent = students.map((s) => ({
    studentId: s.id,
    name: s.name,
    levels: new Map(
      studentChecklistLevels(s.id).rows.map((r) => [r.key, { level: r.level, earned: r.computed.earned, max: r.computed.max }]),
    ),
  }));
  const rows = AI_SL_CHECKLIST.map((r) => ({
    key: r.key,
    code: r.code,
    section: r.section,
    subtopic: r.subtopic,
    sheet: r.sheet,
    statement: r.statement,
    gdc: r.gdc,
    practice: practiceCodes(r, 3),
  }));
  return { rows: summariseClassTargets(rows, byStudent), students: students.length };
}
