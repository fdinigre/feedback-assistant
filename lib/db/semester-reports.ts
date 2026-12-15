import "server-only";

import { getDb } from "@/lib/db/index";

/**
 * What the teacher has decided for one student's semester report: a level per
 * criterion (or a 1-7 grade where there are no criteria), the Self-Direction
 * rating, the comment, her own note for the AI, and whether she has entered it
 * in Toddle yet.
 *
 * The comment is stored with the token {{NAME}} where the name goes, so a
 * screen with names hidden never saves a code in place of the name.
 *
 * Its own table, created on first use, like lib/db/mistake-categories.ts.
 */

export type SemesterReport = {
  studentId: number;
  semester: string;
  /** "A" -> 6. A criterion she has not set is absent. */
  levels: Record<string, number>;
  /** Only where it is not worked out from the criteria (a DP class). */
  grade: number | null;
  selfDirection: string | null;
  comment: string;
  note: string;
  enteredAt: string | null;
  updatedAt: string;
};

type Row = {
  student_id: number;
  semester: string;
  levels: string;
  grade: number | null;
  self_direction: string | null;
  comment: string;
  note: string;
  entered_at: string | null;
  updated_at: string;
};

function db() {
  const instance = getDb();
  instance.exec(`
    CREATE TABLE IF NOT EXISTS semester_reports (
      student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
      semester TEXT NOT NULL,
      levels TEXT NOT NULL DEFAULT '{}',
      grade INTEGER,
      self_direction TEXT,
      comment TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      entered_at TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      PRIMARY KEY (student_id, semester)
    );
  `);
  return instance;
}

function parseLevels(raw: string): Record<string, number> {
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed ?? {})) {
      if (typeof v === "number" && Number.isInteger(v)) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function fromRow(r: Row): SemesterReport {
  return {
    studentId: r.student_id,
    semester: r.semester,
    levels: parseLevels(r.levels),
    grade: r.grade,
    selfDirection: r.self_direction,
    comment: r.comment,
    note: r.note,
    enteredAt: r.entered_at,
    updatedAt: r.updated_at,
  };
}

export function getSemesterReport(studentId: number, semester: string): SemesterReport | null {
  const row = db()
    .prepare("SELECT * FROM semester_reports WHERE student_id = ? AND semester = ?")
    .get(studentId, semester) as Row | undefined;
  return row ? fromRow(row) : null;
}

/** Every saved report for the semester among these students, by student id. */
export function listSemesterReports(studentIds: number[], semester: string): Map<number, SemesterReport> {
  const out = new Map<number, SemesterReport>();
  if (studentIds.length === 0) return out;
  const rows = db()
    .prepare(
      `SELECT * FROM semester_reports WHERE semester = ? AND student_id IN (${studentIds.map(() => "?").join(",")})`
    )
    .all(semester, ...studentIds) as Row[];
  for (const r of rows) out.set(r.student_id, fromRow(r));
  return out;
}

/** Saves the fields given and keeps the rest. */
export function saveSemesterReport(
  studentId: number,
  semester: string,
  patch: Partial<Pick<SemesterReport, "levels" | "grade" | "selfDirection" | "comment" | "note">>
): SemesterReport {
  const current = getSemesterReport(studentId, semester);
  const next = {
    levels: patch.levels ?? current?.levels ?? {},
    grade: patch.grade !== undefined ? patch.grade : (current?.grade ?? null),
    selfDirection: patch.selfDirection !== undefined ? patch.selfDirection : (current?.selfDirection ?? null),
    comment: patch.comment ?? current?.comment ?? "",
    note: patch.note ?? current?.note ?? "",
  };
  db()
    .prepare(
      `INSERT INTO semester_reports (student_id, semester, levels, grade, self_direction, comment, note, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
       ON CONFLICT (student_id, semester) DO UPDATE SET
         levels = excluded.levels, grade = excluded.grade, self_direction = excluded.self_direction,
         comment = excluded.comment, note = excluded.note, updated_at = excluded.updated_at`
    )
    .run(studentId, semester, JSON.stringify(next.levels), next.grade, next.selfDirection, next.comment, next.note);
  return getSemesterReport(studentId, semester)!;
}

/** Ticked once she has put it into Toddle; untick to take it off. */
export function setSemesterReportEntered(studentId: number, semester: string, entered: boolean): void {
  if (!getSemesterReport(studentId, semester)) saveSemesterReport(studentId, semester, {});
  db()
    .prepare(
      "UPDATE semester_reports SET entered_at = CASE WHEN ? THEN datetime('now') ELSE NULL END WHERE student_id = ? AND semester = ?"
    )
    .run(entered ? 1 : 0, studentId, semester);
}
