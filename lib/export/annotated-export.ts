import "server-only";

import fs from "node:fs";
import path from "node:path";
import { effectiveLevel } from "@/lib/assessment/ai-default";
import { isFmTest } from "@/lib/assessment/course";
import { formatTestScore, testScore } from "@/lib/assessment/test-score";
import { buildAnnotatedPaper, type PaperHeader } from "@/lib/annotate/annotated-paper";
import { getPaperAnnotations, getReport, getStudent, listCriterionLevels } from "@/lib/db/queries";
import { injectName } from "@/lib/render/names";
import { safeFileBase } from "@/lib/render/report-file";
import type { AssessmentRow, SubmissionRow } from "@/lib/types";

/**
 * What the first page's margin says: whose paper, which criterion, which level.
 * A level is "suggested" until the teacher has set it or approved the report.
 */
export function annotatedHeader(args: {
  studentName: string;
  assessmentTitle: string;
  levels: { criterion: string; level: number; settled: boolean }[];
  scoreLine: string | null;
}): PaperHeader {
  const { studentName, assessmentTitle, levels, scoreLine } = args;
  if (scoreLine) return { title: `${studentName} – ${assessmentTitle}`, lines: [scoreLine] };
  if (levels.length === 1) {
    const l = levels[0];
    return { title: `${studentName} – Criterion ${l.criterion}`, lines: [`${l.settled ? "Level" : "Suggested level"}: ${l.level}`] };
  }
  return {
    title: `${studentName} – ${assessmentTitle}`,
    lines: levels.map((l) => `Criterion ${l.criterion}: ${l.settled ? "level" : "suggested level"} ${l.level}`),
  };
}

/**
 * One student's annotated paper as a PDF: every page of the scan as handed in
 * (unmasked: it goes back to the student), the saved comments in the margin.
 * Built on this computer; nothing here goes to the AI. Null when no comments
 * have been written for the paper yet.
 */
export function buildSubmissionAnnotated(
  assessment: AssessmentRow,
  submission: SubmissionRow
): { fileBase: string; bytes: Buffer } | null {
  const saved = getPaperAnnotations(submission.id);
  if (!saved || saved.annotations.length === 0) return null;
  const dir = path.join(process.cwd(), "data", "pages", String(submission.id));
  const pages: Uint8Array[] = [];
  for (let n = 1; n <= (submission.page_count ?? 0); n++) {
    const file = path.join(dir, `page-${n}.png`);
    if (!fs.existsSync(file)) break; // comments on a later page fall onto the last one there is
    pages.push(fs.readFileSync(file));
  }
  if (pages.length === 0) return null;

  const student = submission.student_id ? getStudent(submission.student_id) : undefined;
  const studentName = student?.name ?? `Unassigned (submission ${submission.id})`;
  const approved = getReport(submission.id)?.status === "approved";
  const score = isFmTest(assessment) ? testScore(assessment, submission) : null;
  const header = annotatedHeader({
    studentName,
    assessmentTitle: assessment.title,
    levels: isFmTest(assessment)
      ? []
      : listCriterionLevels(submission.id).map((l) => ({
          criterion: l.criterion,
          level: effectiveLevel(l, assessment),
          settled: approved || l.level_final != null,
        })),
    scoreLine: score ? `Score: ${formatTestScore(score)}` : null,
  });
  const annotations = saved.annotations.map((a) => ({
    ...a,
    comment: student ? injectName(a.comment, student.name, student.pseudonym) : a.comment,
  }));
  return {
    fileBase: `${safeFileBase(studentName)} - ${safeFileBase(assessment.title)} (annotated)`,
    bytes: buildAnnotatedPaper({ pages, annotations, header }),
  };
}
