import "server-only";

// Writes the comments for the annotated copy of one marked paper: one AI call that
// reads the page images (the same masked pages transcription sends) beside the
// marking already on record, and answers with a short comment per question and
// where on the page that question's answer is. Nothing is re-marked.

import fs from "node:fs";
import path from "node:path";
import { effectiveLevel, effectivePoints } from "@/lib/assessment/ai-default";
import { isFmTest, isProject, questionsForStudent } from "@/lib/assessment/course";
import { resolveStoredPath } from "@/lib/assessment/file-paths";
import { buildAnnotatePrompt, readAnnotations, type AnnotateQuestion } from "@/lib/annotate/comments";
import { readSummary, summaryPromptBlock } from "@/lib/annotate/summary";
import { strandRowsFor } from "@/lib/annotate/summary-data";
import {
  getAssessment,
  getStudent,
  getSubmission,
  listCriterionLevels,
  listGradings,
  listQuestions,
  listSubmissionDocuments,
  listTranscripts,
  savePaperAnnotations,
} from "@/lib/db/queries";
import { isHandMark } from "@/lib/marks-import/labels";
import { renderResolvedTranscript } from "@/lib/pipeline/grade";
import { getForbiddenNames, scrubOutput } from "@/lib/pipeline/guards";
import { runClaudeJson } from "@/lib/pipeline/run";
import { pageImagesToSend, rosterNamesInPdfText } from "@/lib/pipeline/transcribe";
import { subjectKeyOf } from "@/lib/profiles/assessment-subject";
import { wordingFor } from "@/lib/profiles/marking";
import type { AssessmentRow, SubmissionRow } from "@/lib/types";

const PAGES_ROOT = path.join(process.cwd(), "data", "pages");

/** Why a paper cannot have an annotated copy, in the teacher's words; null when it can. */
export function annotateBlock(assessment: AssessmentRow, submission: SubmissionRow): string | null {
  if (assessment.programme !== "MYP" || isProject(assessment)) {
    return "Annotated copies are made for MYP papers marked question by question.";
  }
  if (submission.status === "absent") return "This student is marked absent.";
  if ((submission.page_count ?? 0) === 0 || !fs.existsSync(path.join(PAGES_ROOT, String(submission.id)))) {
    return "This paper has no scanned pages to write on.";
  }
  if (listGradings(submission.id).length === 0) return "Mark this paper first: the comments are written from the marking.";
  return null;
}

// One paper is never annotated twice at once (a second click, or another tab).
const store = globalThis as unknown as { __annotating?: Set<number> };
const running = () => (store.__annotating ??= new Set<number>());

export type AnnotateResult = { submissionId: number; count: number; summary: boolean };

export async function annotateSubmission(submissionId: number): Promise<AnnotateResult> {
  const submission = getSubmission(submissionId);
  if (!submission) throw new Error(`annotate: submission ${submissionId} not found`);
  const assessment = getAssessment(submission.assessment_id);
  if (!assessment) throw new Error(`annotate: assessment ${submission.assessment_id} not found`);
  const block = annotateBlock(assessment, submission);
  if (block) throw new Error(block);
  if (submission.student_id == null) throw new Error("Choose the student for this paper first.");
  const student = getStudent(submission.student_id);
  if (!student) throw new Error(`annotate: student ${submission.student_id} not found`);
  if (running().has(submissionId)) {
    throw new Error("The comments for this paper are already being written. Wait for them to finish.");
  }

  const forbiddenNames = getForbiddenNames(student.class_id);
  // The same pages transcription sends: scratch pages left out, the name area masked.
  const dir = path.join(PAGES_ROOT, String(submission.id));
  const imagePaths = pageImagesToSend(dir, submission.scratch_pages ?? [], !assessment.no_name_mask);
  const pageOfImage = imagePaths.map((p) => Number(/page-(\d+)/.exec(path.basename(p))?.[1] ?? 1));
  if (!imagePaths.some((p) => path.basename(p) === "page-1-masked.png")) {
    // Sent unmasked by the teacher's choice: checked for class-list names where the PDF has text.
    const docs = listSubmissionDocuments(submission.id);
    const ownPdf = submission.pdf_path?.toLowerCase().endsWith(".pdf") && !docs.some((d) => d.file_path === submission.pdf_path);
    const pdf = ownPdf ? resolveStoredPath(submission.pdf_path) : null;
    const hit = (pdf ? rosterNamesInPdfText(pdf, forbiddenNames) : []).find((h) => pageOfImage.includes(h.page));
    if (hit) {
      throw new Error(
        `Page ${hit.page} of this paper has a name from the class list on it ("${hit.name}"), so it was not sent to the AI. ` +
          `Turn the name mask back on in setup, or take the name out of the file and upload it again.`
      );
    }
  }

  const questions = questionsForStudent(listQuestions(assessment.id), student);
  const gradingByQuestion = new Map(listGradings(submission.id).map((g) => [g.question_id, g.content]));
  const transcriptByQuestion = new Map(listTranscripts(submission.id).map((t) => [t.question_id, t.content]));
  const items: AnnotateQuestion[] = [];
  for (const q of questions) {
    const g = gradingByQuestion.get(q.id);
    if (!g) continue;
    const tq = transcriptByQuestion.get(q.id);
    items.push({
      number: q.number,
      points: effectivePoints(g),
      maxPoints: q.max_points,
      blank: tq?.blank ?? false,
      evidence: isHandMark(g.evidence) ? "the teacher marked this by hand and wrote no reason." : g.evidence,
      work: tq && !tq.blank ? renderResolvedTranscript(tq) : "",
    });
  }
  if (items.length === 0) throw new Error("Mark this paper first: the comments are written from the marking.");

  const total = items.reduce((s, q) => s + q.points, 0);
  const max = items.reduce((s, q) => s + q.maxPoints, 0);
  const levels = listCriterionLevels(submission.id);
  const levelBlock =
    isFmTest(assessment) || levels.length === 0
      ? `${total} out of ${max} points.`
      : levels.map((l) => `- Criterion ${l.criterion}: level ${effectiveLevel(l, assessment)}. ${l.evidence}`).join("\n");

  // A Criterion B or D paper also gets the strand table and a comment on its last page.
  const strands = isFmTest(assessment) ? [] : strandRowsFor(assessment.id, submission.id);

  const prompt = buildAnnotatePrompt({
    pseudonym: student.pseudonym,
    assessmentTitle: assessment.title,
    subjectNoun: wordingFor(subjectKeyOf(assessment)).noun,
    imageCount: imagePaths.length,
    questions: items,
    levelBlock,
    teacherInstructions: assessment.report_instructions,
    summaryBlock: strands.length > 0 ? summaryPromptBlock(strands) : null,
  });

  running().add(submissionId);
  try {
    const raw = await runClaudeJson<unknown>({ purpose: "annotate", prompt, imagePaths, forbiddenNames });
    const scrub = (text: string) => scrubOutput(text, forbiddenNames).text.split(student.pseudonym).join("").trim();
    // With a summary asked for, the answer is an object holding the comments; a bare
    // list (the summary forgotten) still gives the margin comments.
    const answer = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : null;
    const annotations = readAnnotations(answer ? answer.comments : raw, {
      pageOfImage,
      questionNumbers: items.map((q) => q.number),
      scrub,
    });
    if (annotations.length === 0) throw new Error("The AI returned no usable comments for this paper. Try again.");
    const summary = answer && strands.length > 0 ? readSummary(answer, strands, scrub) : null;
    // Written again, the summary is replaced with the comments (or removed with them).
    savePaperAnnotations(submission.id, annotations, summary);
    return { submissionId: submission.id, count: annotations.length, summary: summary !== null };
  } finally {
    running().delete(submissionId);
  }
}
