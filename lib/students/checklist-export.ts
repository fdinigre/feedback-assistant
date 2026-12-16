import "server-only";

import { getClass, getStudent, listStudents } from "@/lib/db/queries";
import { fillChecklist, readChecklistTemplate } from "@/lib/export/ai-sl-checklist";
import { createZip, type ZipEntry } from "@/lib/export/zip";
import { reviewNote, studentChecklistLevels } from "@/lib/students/target-levels";

const FILE_TITLE = "AI SL Learning Targets Checklist";

function safeName(name: string): string {
  return name.replace(/[\\/:*?"<>|]+/g, "").replace(/\s+/g, " ").trim() || "Student";
}

/** One student's checklist, filled in with the app's levels (or the teacher's own where set). */
export async function buildStudentChecklist(
  studentId: number,
  today: string = new Date().toISOString().slice(0, 10)
): Promise<{ fileName: string; content: Buffer } | null> {
  const student = getStudent(studentId);
  if (!student) return null;
  const { rows } = studentChecklistLevels(studentId);
  const content = await fillChecklist(
    readChecklistTemplate(),
    rows.map((r) => ({
      sheet: r.sheet,
      row: r.row,
      level: r.level,
      date: r.level === 0 ? null : r.override ? today : (r.computed.lastDate ?? today),
      note: reviewNote(r),
    }))
  );
  return { fileName: `${FILE_TITLE} - ${safeName(student.name)}.xlsx`, content };
}

/** Every student in the class, one filled-in checklist each, in one zip. */
export async function buildClassChecklists(classId: number): Promise<{ fileName: string; content: Buffer } | null> {
  const cls = getClass(classId);
  if (!cls) return null;
  const entries: ZipEntry[] = [];
  const used = new Set<string>();
  for (const s of listStudents(classId)) {
    const one = await buildStudentChecklist(s.id);
    if (!one) continue;
    let name = one.fileName;
    if (used.has(name.toLowerCase())) name = name.replace(/\.xlsx$/, ` (${s.id}).xlsx`);
    used.add(name.toLowerCase());
    entries.push({ name, content: one.content });
  }
  if (entries.length === 0) return null;
  return { fileName: `${FILE_TITLE} - ${safeName(cls.name)}.zip`, content: createZip(entries) };
}
