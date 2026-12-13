import fs from "node:fs";
import path from "node:path";
import { getIaExploration, getLatestIaDocument, getLatestIaOutput, getStudent } from "@/lib/db/queries";
import { buildFinalPdfs } from "@/lib/ia/annotate-pdf";
import { injectNameFinalMarks } from "@/lib/ia/render";
import { iaSchemeForStudent } from "@/lib/ia/scheme";
import type { IaFinalMarks, IaOutputRow, StudentRow } from "@/lib/types";

export type FinalPdfKind = "teacher" | "moderator" | "notes";
export const FINAL_PDF_LABEL: Record<FinalPdfKind, string> = {
  teacher: "IA final (teacher copy)",
  moderator: "IA final (moderator copy)",
  notes: "IA final (moderator notes)",
};

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Everything a marked final downloads as, built on this computer from the saved
 * marks; nothing goes to the AI. Undefined when there is no final or no marks.
 * `file` is the final as the student submitted it.
 */
export function buildIaFinalFiles(explorationId: number):
  | {
      student: StudentRow;
      output: IaOutputRow;
      file: { bytes: Buffer; ext: string } | null;
      teacher: Buffer;
      moderator: Buffer | null;
      notes: Buffer;
    }
  | undefined {
  const exploration = getIaExploration(explorationId);
  const student = exploration ? getStudent(exploration.student_id) : undefined;
  const final = getLatestIaDocument(explorationId, "final");
  const output = getLatestIaOutput(explorationId, "final_marks");
  if (!student || !final || !output) return undefined;

  let scheme: ReturnType<typeof iaSchemeForStudent> | null = null;
  try {
    scheme = iaSchemeForStudent(student.id);
  } catch {
    // the maths names and maxima are used
  }
  const onDisk = !!final.file_path && fs.existsSync(final.file_path);
  const isPdf = onDisk && path.extname(final.file_path as string).toLowerCase() === ".pdf";
  const marks = injectNameFinalMarks(output.content as IaFinalMarks, student.name, student.pseudonym);
  // What the moderator reads says "the candidate", never a name. Saved marks have the
  // first name where the AI wrote its placeholder, so that is taken out as well.
  const first = student.name.trim().split(/\s+/)[0] ?? "";
  const firstRe = first.length >= 2 ? new RegExp(`(?<![\\p{L}])${escapeRe(first)}(?![\\p{L}])`, "gu") : null;
  const about = (text: string) => {
    let out = text.split("{{NAME}}").join("the candidate").split(student.pseudonym).join("the candidate");
    if (firstRe) out = out.replace(firstRe, "the candidate");
    // at the start of a sentence it takes a capital
    return out.replace(/(^|[.!?]\s+)the candidate/g, "$1The candidate");
  };
  const built = buildFinalPdfs({
    pdfBytes: isPdf ? fs.readFileSync(final.file_path as string) : null,
    marks,
    about,
    studentName: student.name,
    ...(scheme && !scheme.mathematics ? { scheme: { criteria: scheme.criteria, total: scheme.total } } : {}),
  });
  return {
    student,
    output,
    file: onDisk
      ? {
          bytes: fs.readFileSync(final.file_path as string),
          ext: (path.extname(final.original_name ?? "") || path.extname(final.file_path as string)).toLowerCase(),
        }
      : null,
    teacher: built.teacherCopy,
    moderator: built.moderatorCopy,
    notes: built.moderatorNotes,
  };
}
