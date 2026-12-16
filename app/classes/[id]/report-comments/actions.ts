"use server";

import { revalidatePath } from "next/cache";
import { getClass, getSelfDirectionDecision, getStudent, listStudents, namesHidden, setSelfDirectionDecision, shownStudent } from "@/lib/db/queries";
import { getSemesterReport, saveSemesterReport, setSemesterReportEntered } from "@/lib/db/semester-reports";
import { addCommentModel, removeCommentModel } from "@/lib/report-comments/style";
import { draftComment } from "@/lib/report-comments/draft";
import { matchComments } from "@/lib/report-comments/import";
import { anonymiser } from "@/lib/report-comments/evidence";
import { addSemesterToProfiles } from "@/lib/report-comments/to-profile";
import { isSelfDirectionLevel } from "@/lib/report-comments/rules";
import { getForbiddenNames, nameRegex, scrubOutput } from "@/lib/pipeline/guards";
import { firstNameOf } from "@/lib/render/names";
import type { StudentRow } from "@/lib/types";

export type ReportFormState = {
  /** Goes up by one on every finished save, so the page can show "Saved ✓". */
  done: number;
  error: string | null;
  /** A new draft, with the name in as the screen shows it. */
  comment?: string;
  warnings?: string[];
};

type Input = {
  levels: Record<string, number>;
  grade: number | null;
  selfDirection: string | null;
  comment: string;
  note: string;
};

/** The name the screen shows: the given name, or the student's code while names are hidden. */
function shownName(student: StudentRow): string {
  return namesHidden() ? student.pseudonym : firstNameOf(student.name);
}

/** The comment as stored: whichever form of the name the screen showed becomes {{NAME}}. */
function toStored(comment: string, student: StudentRow): string {
  let out = comment.trim();
  if (student.pseudonym) out = out.split(student.pseudonym).join("{{NAME}}");
  const given = firstNameOf(student.name);
  if (given) out = out.replace(nameRegex(given, "g"), "{{NAME}}");
  return out;
}

function readInput(form: FormData): Input | string {
  let levels: Record<string, number> = {};
  try {
    const raw = JSON.parse(String(form.get("levels") ?? "{}")) as Record<string, unknown>;
    for (const letter of ["A", "B", "C", "D"]) {
      const v = raw[letter];
      if (v === null || v === undefined || v === "") continue;
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 8) return `Criterion ${letter} needs a level from 0 to 8.`;
      levels = { ...levels, [letter]: n };
    }
  } catch {
    return "The levels could not be read. Reload the page and try again.";
  }
  const gradeRaw = String(form.get("grade") ?? "");
  const grade = gradeRaw === "" ? null : Number(gradeRaw);
  if (grade !== null && (!Number.isInteger(grade) || grade < 1 || grade > 7)) return "The grade must be from 1 to 7.";
  const sd = String(form.get("selfDirection") ?? "");
  if (sd && !isSelfDirectionLevel(sd)) return "Unknown Self-Direction level.";
  const comment = String(form.get("comment") ?? "");
  const note = String(form.get("note") ?? "");
  if (comment.length > 3000) return "The comment is too long to save.";
  if (note.length > 1500) return "Your note is too long: keep it under 1,500 characters.";
  return { levels, grade, selfDirection: sd || null, comment, note };
}

function save(student: StudentRow, semester: string, input: Input): void {
  saveSemesterReport(student.id, semester, {
    levels: input.levels,
    grade: input.grade,
    selfDirection: input.selfDirection,
    comment: toStored(input.comment, student),
    note: input.note.trim(),
  });
  // One Self-Direction decision per student, shared with the student page.
  const current = getSelfDirectionDecision(student.id);
  if (input.selfDirection && current?.level !== input.selfDirection) {
    setSelfDirectionDecision(student.id, input.selfDirection, current?.note ?? "");
  }
}

function refresh(classId: number, studentId: number): void {
  revalidatePath(`/classes/${classId}/report-comments`);
  revalidatePath(`/students/${studentId}`);
}

const SEMESTER = /^\d{4}-\d{2} S[12]$/;

export async function saveReportAction(
  classId: number,
  studentId: number,
  semester: string,
  prev: ReportFormState,
  form: FormData
): Promise<ReportFormState> {
  const student = getStudent(studentId);
  if (!student || student.class_id !== classId) return { done: prev.done, error: "Student not found in this class." };
  if (!SEMESTER.test(semester)) return { done: prev.done, error: "Unknown semester." };
  const input = readInput(form);
  if (typeof input === "string") return { done: prev.done, error: input };
  save(student, semester, input);
  refresh(classId, studentId);
  return { done: prev.done + 1, error: null };
}

export async function draftCommentAction(
  classId: number,
  studentId: number,
  semester: string,
  prev: ReportFormState,
  form: FormData
): Promise<ReportFormState> {
  const student = getStudent(studentId);
  if (!student || student.class_id !== classId) return { done: prev.done, error: "Student not found in this class." };
  if (!SEMESTER.test(semester)) return { done: prev.done, error: "Unknown semester." };
  const input = readInput(form);
  if (typeof input === "string") return { done: prev.done, error: input };
  // Her choices are saved first: the draft is written from them.
  save(student, semester, input);
  try {
    const draft = await draftComment(studentId, semester, {
      levels: input.levels,
      grade: input.grade,
      selfDirection: input.selfDirection,
      note: input.note,
    });
    saveSemesterReport(studentId, semester, { comment: draft.text });
    refresh(classId, studentId);
    return {
      done: prev.done + 1,
      error: null,
      comment: draft.text.split("{{NAME}}").join(shownName(student)),
      warnings: draft.warnings,
    };
  } catch (err) {
    return { done: prev.done, error: err instanceof Error ? err.message : String(err) };
  }
}

export async function setEnteredAction(
  classId: number,
  studentId: number,
  semester: string,
  entered: boolean,
  prev: ReportFormState,
  form: FormData
): Promise<ReportFormState> {
  const student = getStudent(studentId);
  if (!student || student.class_id !== classId) return { done: prev.done, error: "Student not found in this class." };
  if (!SEMESTER.test(semester)) return { done: prev.done, error: "Unknown semester." };
  // What is on screen is saved too, so "entered" never marks an older comment.
  const input = readInput(form);
  if (typeof input === "string") return { done: prev.done, error: input };
  save(student, semester, input);
  setSemesterReportEntered(studentId, semester, entered);
  refresh(classId, studentId);
  return { done: prev.done + 1, error: null };
}

export type ProfileState = { done: number; error: string | null; message: string | null };

/** End of semester: her decided grades join each student's prior grades on the profile. */
export async function addToProfilesAction(classId: number, semester: string, prev: ProfileState): Promise<ProfileState> {
  if (!SEMESTER.test(semester)) return { ...prev, error: "Unknown semester." };
  try {
    const { added, nothingDecided } = addSemesterToProfiles(classId, semester);
    revalidatePath(`/classes/${classId}/report-comments`);
    revalidatePath(`/classes/${classId}`);
    revalidatePath("/students", "layout");
    return {
      done: prev.done + 1,
      error: null,
      message:
        `Added to ${added} profile${added === 1 ? "" : "s"} ✓` +
        (nothingDecided ? ` · ${nothingDecided} with no grades saved yet, left out` : ""),
    };
  } catch (err) {
    return { ...prev, error: err instanceof Error ? err.message : String(err) };
  }
}

export type ClassRowInput = {
  studentId: number;
  levels: Record<string, number>;
  grade: number | null;
  selfDirection: string | null;
  note: string;
};

/** The whole-class table: levels, Self Direction and notes for every row. Comments are left as they are. */
export async function saveClassRowsAction(
  classId: number,
  semester: string,
  rows: ClassRowInput[]
): Promise<{ error: string | null; saved: number }> {
  if (!SEMESTER.test(semester)) return { error: "Unknown semester.", saved: 0 };
  const checked: { student: StudentRow; input: Input }[] = [];
  for (const row of rows) {
    const student = getStudent(row.studentId);
    if (!student || student.class_id !== classId) return { error: "A student is not in this class.", saved: 0 };
    const form = new FormData();
    form.set("levels", JSON.stringify(row.levels ?? {}));
    form.set("grade", row.grade == null ? "" : String(row.grade));
    form.set("selfDirection", row.selfDirection ?? "");
    form.set("note", row.note ?? "");
    const input = readInput(form);
    if (typeof input === "string") return { error: `${shownStudent(student).name}: ${input}`, saved: 0 };
    checked.push({ student, input });
  }
  for (const { student, input } of checked) {
    saveSemesterReport(student.id, semester, {
      levels: input.levels,
      grade: input.grade,
      selfDirection: input.selfDirection,
      note: input.note.trim(),
    });
    const current = getSelfDirectionDecision(student.id);
    if (input.selfDirection && current?.level !== input.selfDirection) {
      setSelfDirectionDecision(student.id, input.selfDirection, current?.note ?? "");
    }
  }
  revalidatePath(`/classes/${classId}/report-comments`);
  return { error: null, saved: checked.length };
}

/** Her rewritten comment, as stored ({{NAME}} for the name), with any other class-list name taken out too. */
function modelText(studentId: number, semester: string): string | null {
  const text = getSemesterReport(studentId, semester)?.comment.trim() ?? "";
  if (!text) return null;
  return scrubOutput(text, getForbiddenNames()).text;
}

function setModel(student: StudentRow, semester: string, on: boolean): string | null {
  if (!on) {
    removeCommentModel(`${student.id}-${semester}`);
    return null;
  }
  const text = modelText(student.id, semester);
  if (!text) return "Write or save a comment first.";
  addCommentModel({ text, studentId: student.id, semester, className: getClass(student.class_id)?.name ?? "" });
  return null;
}

/**
 * "Use as a model": the comment on screen is saved, then kept as an example the
 * next drafts are written to read like. Pressed again, it is taken off.
 */
export async function setModelAction(
  classId: number,
  studentId: number,
  semester: string,
  on: boolean,
  prev: ReportFormState,
  form: FormData
): Promise<ReportFormState> {
  const student = getStudent(studentId);
  if (!student || student.class_id !== classId) return { done: prev.done, error: "Student not found in this class." };
  if (!SEMESTER.test(semester)) return { done: prev.done, error: "Unknown semester." };
  const input = readInput(form);
  if (typeof input === "string") return { done: prev.done, error: input };
  save(student, semester, input);
  const error = setModel(student, semester, on);
  if (error) return { done: prev.done, error };
  refresh(classId, studentId);
  revalidatePath("/settings");
  return { done: prev.done + 1, error: null };
}

/** The class table's version: uses the comment as saved. */
export async function setModelFromSavedAction(
  classId: number,
  studentId: number,
  semester: string,
  on: boolean
): Promise<{ error: string | null }> {
  const student = getStudent(studentId);
  if (!student || student.class_id !== classId) return { error: "Student not found in this class." };
  if (!SEMESTER.test(semester)) return { error: "Unknown semester." };
  const error = setModel(student, semester, on);
  if (error) return { error };
  revalidatePath(`/classes/${classId}/report-comments`);
  revalidatePath("/settings");
  return { error: null };
}

export type ImportState = {
  done: number;
  error: string | null;
  /** Who got a comment and what could not be placed; shown on her screen only. */
  imported: string[];
  unmatched: string[];
  repeated: string[];
};

/**
 * Comments she wrote elsewhere, pasted in and matched to students here, on her
 * computer. Each is saved as the student's comment with {{NAME}} for the name;
 * with "use as models" ticked they also become examples for future drafts.
 */
export async function importCommentsAction(
  classId: number,
  semester: string,
  prev: ImportState,
  form: FormData
): Promise<ImportState> {
  const base = { done: prev.done, imported: [], unmatched: [], repeated: [] };
  if (!SEMESTER.test(semester)) return { ...base, error: "Unknown semester." };
  const pasted = String(form.get("pasted") ?? "");
  if (!pasted.trim()) return { ...base, error: "Paste your comments first." };
  if (pasted.length > 200_000) return { ...base, error: "That is too much text at once." };
  const asModels = form.get("models") === "on";

  const students = listStudents(classId);
  const { matches, unmatched, repeated } = matchComments(
    pasted,
    students.map((s) => ({ id: s.id, name: s.name }))
  );
  const byId = new Map(students.map((s) => [s.id, s]));
  const forbidden = getForbiddenNames();
  for (const m of matches) {
    const student = byId.get(m.studentId)!;
    const stored = anonymiser(student)(m.comment).replace(/\{\{NAME\}\}(\s+\{\{NAME\}\})+/g, "{{NAME}}");
    // The draft it replaces, kept beside hers so the next drafts can learn from the difference.
    const before = getSemesterReport(student.id, semester)?.comment.trim() ?? "";
    saveSemesterReport(student.id, semester, { comment: stored });
    if (asModels) {
      addCommentModel({
        text: scrubOutput(stored, forbidden).text,
        ...(before && before !== stored ? { before: scrubOutput(before, forbidden).text } : {}),
        studentId: student.id,
        semester,
        className: getClass(classId)?.name ?? "",
      });
    }
  }
  revalidatePath(`/classes/${classId}/report-comments`);
  revalidatePath("/settings");
  const shown = (id: number) => shownStudent(byId.get(id)!).name;
  return {
    done: prev.done + 1,
    error: matches.length === 0 ? "No comment could be matched to a student in this class." : null,
    imported: matches.map((m) => shown(m.studentId)),
    unmatched: unmatched.map((u) => (u.length > 90 ? `${u.slice(0, 90)}…` : u)),
    repeated: repeated.map(shown),
  };
}
