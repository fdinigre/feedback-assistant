import "server-only";

import { getDb } from "@/lib/db";
import type { GuideContent } from "./extract";

export type SubjectGuideRow = {
  id: number;
  subject: string;
  year: string;
  file_name: string;
  content: GuideContent;
  status: "draft" | "confirmed";
  uploaded_at: string;
  confirmed_at: string | null;
};

type Raw = Omit<SubjectGuideRow, "content"> & { content: string };
const map = (r: Raw): SubjectGuideRow => ({ ...r, content: JSON.parse(r.content) as GuideContent });

/** The year a class's guide is read for: MYP classes here are grades 9 and above, which use the year 5 criteria. */
export function guideYear(programme: "MYP" | "DP"): string {
  return programme === "DP" ? "DP" : "MYP5";
}

export function getSubjectGuide(subject: string, year: string): SubjectGuideRow | undefined {
  const row = getDb()
    .prepare("SELECT * FROM subject_guides WHERE subject = ? AND year = ?")
    .get(subject, year) as Raw | undefined;
  return row ? map(row) : undefined;
}

export function getSubjectGuideById(id: number): SubjectGuideRow | undefined {
  const row = getDb().prepare("SELECT * FROM subject_guides WHERE id = ?").get(id) as Raw | undefined;
  return row ? map(row) : undefined;
}

/** A new reading replaces the old one for that subject and year, and starts unconfirmed. */
export function saveSubjectGuideDraft(input: {
  subject: string;
  year: string;
  file_name: string;
  content: GuideContent;
}): SubjectGuideRow {
  getDb()
    .prepare(
      `INSERT INTO subject_guides (subject, year, file_name, content, status, uploaded_at, confirmed_at)
       VALUES (@subject, @year, @file_name, @content, 'draft', datetime('now'), NULL)
       ON CONFLICT (subject, year) DO UPDATE SET
         file_name = excluded.file_name, content = excluded.content,
         status = 'draft', uploaded_at = datetime('now'), confirmed_at = NULL`
    )
    .run({ ...input, content: JSON.stringify(input.content) });
  return getSubjectGuide(input.subject, input.year)!;
}

/** The teacher has checked it: saved as they left it, and from now on it may be used. */
export function confirmSubjectGuide(id: number, content: GuideContent): void {
  getDb()
    .prepare(
      "UPDATE subject_guides SET content = ?, status = 'confirmed', confirmed_at = datetime('now') WHERE id = ?"
    )
    .run(JSON.stringify(content), id);
}

export function deleteSubjectGuide(id: number): void {
  getDb().prepare("DELETE FROM subject_guides WHERE id = ?").run(id);
}

/** Every guide on file, newest first. */
export function listSubjectGuides(): SubjectGuideRow[] {
  return (getDb().prepare("SELECT * FROM subject_guides ORDER BY uploaded_at DESC, id DESC").all() as Raw[]).map(map);
}
