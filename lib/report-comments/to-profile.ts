import "server-only";

import { getClass, listExternalDataBySource, listStudents, upsertExternalData } from "@/lib/db/queries";
import { listSemesterReports, type SemesterReport } from "@/lib/db/semester-reports";
import { mypGrade } from "@/lib/report-comments/rules";

/**
 * At the end of a semester, the grades she decided on the report comments page
 * join the student's prior grades: one PRIOR_GRADES record per student, with the
 * period "2026-27 S1" and the same columns as the prior-grades import template,
 * so the profile, the conference brief and the trend arrows read it like any
 * imported semester. Doing it again replaces that semester's record.
 */

const LETTERS = ["A", "B", "C", "D"] as const;

/** The record for one student, or null when nothing has been decided for them. */
export function priorGradeRecord(report: SemesterReport, programme: "MYP" | "DP"): Record<string, string> | null {
  const match = /^(\d{4}-\d{2}) S([12])$/.exec(report.semester);
  if (!match) return null;
  const data: Record<string, string> = {};
  if (programme === "MYP") {
    for (const l of LETTERS) if (report.levels[l] != null) data[`Criterion ${l}`] = String(report.levels[l]);
    const grade = mypGrade(LETTERS.map((l) => report.levels[l] ?? null));
    if (grade) data["Final grade"] = String(grade.grade);
  } else if (report.grade != null) {
    data["Final grade"] = String(report.grade);
  }
  if (Object.keys(data).length === 0) return null;
  if (report.selfDirection) data["Self Direction"] = report.selfDirection;
  data["Semester"] = match[2];
  data["School year"] = match[1];
  return data;
}

export type ProfileSync = { added: number; nothingDecided: number };

export function addSemesterToProfiles(classId: number, semester: string): ProfileSync {
  const cls = getClass(classId);
  if (!cls) throw new Error("Class not found.");
  const students = listStudents(classId);
  const reports = listSemesterReports(students.map((s) => s.id), semester);
  let added = 0;
  for (const s of students) {
    const report = reports.get(s.id);
    const data = report ? priorGradeRecord(report, cls.programme) : null;
    if (!data) continue;
    upsertExternalData({ student_id: s.id, source: "PRIOR_GRADES", period: semester, data });
    added++;
  }
  return { added, nothingDecided: students.length - added };
}

/** How many students in the class already have this semester among their prior grades. */
export function countInProfiles(classId: number, semester: string): number {
  return listStudents(classId).filter((s) =>
    listExternalDataBySource(s.id, "PRIOR_GRADES").some((r) => r.period === semester)
  ).length;
}
