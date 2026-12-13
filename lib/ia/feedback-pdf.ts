import fs from "node:fs";
import path from "node:path";
import { getIaExploration, getLatestIaDocument, getLatestIaOutput, getStudent } from "@/lib/db/queries";
import { buildAnnotatedPdf, collectMarks, type AnnotatedVersion } from "@/lib/ia/annotate-pdf";
import { validMerges } from "@/lib/ia/merge-comments";
import { injectName } from "@/lib/render/names";
import { injectNameDraftFeedback } from "@/lib/ia/render";
import { parseRubricItems } from "@/lib/ia/rubric-items";
import type { IaDraftFeedback, StudentRow } from "@/lib/types";
import { iaSchemeForStudent, type IaSchemeInfo } from "@/lib/ia/scheme";

export const IA_PDF_LABEL: Record<AnnotatedVersion, string> = {
  teacher: "teacher copy",
  student: "annotated draft",
  "student-visible": "annotated draft, comments printed",
  "student-feedback": "written feedback",
};

/**
 * One of the draft-feedback PDFs for an exploration: the student's latest draft with
 * the latest draft feedback drawn onto it, or the written-feedback document. Built on
 * this computer; nothing goes to the AI. Undefined when there is no draft or feedback.
 */
export function buildIaFeedbackPdf(
  explorationId: number,
  version: AnnotatedVersion,
): { bytes: Buffer; student: StudentRow } | undefined {
  const exploration = getIaExploration(explorationId);
  const student = exploration ? getStudent(exploration.student_id) : undefined;
  const draft = getLatestIaDocument(explorationId, "draft");
  const output = getLatestIaOutput(explorationId, "draft_feedback");
  if (!exploration || !student || !draft || !output) return undefined;

  const feedback = injectNameDraftFeedback(output.content as IaDraftFeedback, student.name, student.pseudonym);
  // The class's IA: the maths exploration's rubric, or another subject's from its guide.
  let scheme: IaSchemeInfo | null = null;
  try {
    scheme = iaSchemeForStudent(student.id);
  } catch {
    // without the rubric, checklist items simply aren't drawn
  }
  const rubricText = scheme?.rubric ?? "";
  const isPdf = !!draft.file_path && path.extname(draft.file_path).toLowerCase() === ".pdf" && fs.existsSync(draft.file_path);
  const rubric = parseRubricItems(rubricText);
  const pdfScheme = scheme && !scheme.mathematics ? { criteria: scheme.criteria, total: scheme.total } : undefined;
  // The student's wording of the comments, kept only for comments that have not changed since it was written.
  const stored = output.content as IaDraftFeedback;
  const studentCopy = version === "student" || version === "student-visible";
  const merges = studentCopy
    ? validMerges(stored.studentMerges, collectMarks(stored, rubric, version, pdfScheme)).map((g) => ({
        ...g,
        comment: injectName(g.comment, student.name, student.pseudonym),
      }))
    : [];
  const { bytes } = buildAnnotatedPdf({
    pdfBytes: isPdf ? fs.readFileSync(draft.file_path as string) : null,
    feedback,
    rubric,
    version,
    studentName: student.name,
    ...(pdfScheme ? { scheme: pdfScheme } : {}),
    merges,
  });
  return { bytes, student };
}
