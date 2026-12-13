import "server-only";

import fs from "node:fs";
import path from "node:path";
import { effectiveLevel } from "@/lib/assessment/ai-default";
import { isFmTest } from "@/lib/assessment/course";
import { formatTestScore, testScore } from "@/lib/assessment/test-score";
import { buildAnnotatedPaper, type PaperHeader, type PaperSummaryPage } from "@/lib/annotate/annotated-paper";
import { summaryView } from "@/lib/annotate/summary";
import { strandRowsFor } from "@/lib/annotate/summary-data";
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
 * How the paper says whose it is: initials and the student's code, never the name.
 * The copy goes back to the student, who knows their own code, and can then be
 * shown or passed on without naming anyone.
 */
export function studentLabel(name: string, code: string): string {
  const initials = name
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0].toUpperCase())
    .join("");
  return [initials, code.trim()].filter(Boolean).join(" · ");
}

/** "AE · S-1042 — Level 6", or with the criterion named when the table covers two. */
export function summaryTitle(studentName: string, levels: { criterion: string; level: number; settled: boolean }[]): string {
  if (levels.length === 0) return studentName;
  const word = (l: { settled: boolean }) => (l.settled ? "Level" : "Suggested level");
  if (levels.length === 1) return `${studentName} — ${word(levels[0])} ${levels[0].level}`;
  return `${studentName} — ${levels.map((l) => `${l.criterion}: ${word(l).toLowerCase()} ${l.level}`).join(", ")}`;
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
  // The first page is the cover with the student's handwritten name on it, so it is
  // left out — unless it is the only page, when leaving it out would leave nothing.
  const first = (submission.page_count ?? 0) > 1 && fs.existsSync(path.join(dir, "page-2.png")) ? 2 : 1;
  const pages: Uint8Array[] = [];
  for (let n = first; n <= (submission.page_count ?? 0); n++) {
    const file = path.join(dir, `page-${n}.png`);
    if (!fs.existsSync(file)) break; // comments on a later page fall onto the last one there is
    pages.push(fs.readFileSync(file));
  }
  if (pages.length === 0) return null;

  const student = submission.student_id ? getStudent(submission.student_id) : undefined;
  const studentName = student?.name ?? `Unassigned (submission ${submission.id})`;
  // On the pages themselves: initials and code. The file is still named for the
  // student, so the teacher can tell the downloads apart.
  const label = student ? studentLabel(student.name, student.pseudonym) : `Submission ${submission.id}`;
  const approved = getReport(submission.id)?.status === "approved";
  const score = isFmTest(assessment) ? testScore(assessment, submission) : null;
  const levels = isFmTest(assessment)
    ? []
    : listCriterionLevels(submission.id).map((l) => ({
        criterion: l.criterion,
        level: effectiveLevel(l, assessment),
        settled: approved || l.level_final != null,
      }));
  const header = annotatedHeader({
    studentName: label,
    assessmentTitle: assessment.title,
    levels,
    scoreLine: score ? `Score: ${formatTestScore(score)}` : null,
  });
  const annotations = saved.annotations.map((a) => ({
    ...a,
    // Pages are numbered from the first one kept; a comment that pointed at the
    // cover goes to the top of the page after it.
    page: Math.max(1, a.page - (first - 1)),
    y: a.page < first ? 0 : a.y,
    comment: student ? injectName(a.comment, student.name, student.pseudonym) : a.comment,
  }));
  // The end summary, for a paper that has one: the saved words beside the bands as ticked now.
  const view = saved.summary ? summaryView(strandRowsFor(assessment.id, submission.id), saved.summary) : null;
  const named = (text: string) => (student ? injectName(text, student.name, student.pseudonym) : text);
  const summary: PaperSummaryPage | null = view && {
    title: summaryTitle(label, levels.filter((l) => view.rows.some((r) => r.criterion === l.criterion))),
    sub: assessment.title,
    rows: view.rows.map((r) => ({ label: r.label, level: r.level, why: named(r.why) })),
    comment: named(view.comment),
  };
  return {
    fileBase: `${safeFileBase(studentName)} - ${safeFileBase(assessment.title)} (annotated)`,
    bytes: buildAnnotatedPaper({ pages, annotations, header, summary }),
  };
}
