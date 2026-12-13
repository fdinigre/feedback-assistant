import "server-only";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  getAssessment,
  getQuestion,
  getStudent,
  getSubmission,
  getTranscript,
  listSubmissionDocuments,
  upsertTranscript,
} from "@/lib/db/queries";
import { extractPdfPageTexts } from "@/lib/assessment/extract-text";
import { resolveStoredPath } from "@/lib/assessment/file-paths";
import { cropPageRegion } from "@/lib/pdf";
import { getForbiddenNames, nameRegex, scrubOutput } from "@/lib/pipeline/guards";
import { runClaudeJson } from "@/lib/pipeline/run";
import { subjectKeyOf } from "@/lib/profiles/assessment-subject";
import { wordingFor } from "@/lib/profiles/marking";
import { appendFromPage, type ReadFlag, type ReadStep } from "@/lib/submissions/from-page";
import { emptyTranscript } from "@/lib/submissions/transcript-edits";
import type { TranscriptQuestion } from "@/lib/types";

const PAGES_ROOT = path.join(process.cwd(), "data", "pages");

/** A box on a page, in fractions of its width and height. */
export type PageRect = { left: number; top: number; width: number; height: number };

export type ReadFromPageResult = {
  /** Lines added, waiting for the teacher; 0 when nothing for the question was found. */
  added: number;
  content: TranscriptQuestion;
};

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

function usableRect(rect: PageRect | null | undefined): PageRect | null {
  if (!rect) return null;
  const values = [rect.left, rect.top, rect.width, rect.height];
  if (!values.every((v) => typeof v === "number" && Number.isFinite(v))) return null;
  const left = clamp01(rect.left);
  const top = clamp01(rect.top);
  const width = Math.min(clamp01(rect.width), 1 - left);
  const height = Math.min(clamp01(rect.height), 1 - top);
  return width >= 0.02 && height >= 0.02 ? { left, top, width, height } : null;
}

/**
 * The image of one page that may be sent, by the same rules as the first reading
 * (lib/pipeline/transcribe.ts): a page with a name mask goes masked, page 1 never
 * goes without its mask unless the teacher said the papers carry no names, and a
 * page whose own text holds a name from the class list is not sent at all.
 */
function pageImageToSend(args: {
  submissionId: number;
  page: number;
  noNameMask: boolean;
  pdfPath: string | null;
  forbiddenNames: string[];
}): string {
  const { submissionId, page, noNameMask, pdfPath, forbiddenNames } = args;
  const dir = path.join(PAGES_ROOT, String(submissionId));
  const plain = path.join(dir, `page-${page}.png`);
  if (!fs.existsSync(plain)) throw new Error(`This paper has no page ${page}.`);

  const hasName = (text: string) => forbiddenNames.some((name) => nameRegex(name, "i").test(text));
  const refuse = () =>
    new Error(
      `Page ${page} has a name from the class list in its text, so it was not sent to the AI. ` +
        `Type the lines in yourself with "Add a line the AI missed".`
    );

  // A PDF added to the paper: its pages are checked one by one, as on the first reading.
  const docs = listSubmissionDocuments(submissionId);
  for (const doc of docs) {
    if (doc.kind !== "pdf" || doc.first_page == null) continue;
    const file = resolveStoredPath(doc.file_path);
    if (!file) continue;
    const text = extractPdfPageTexts(file)[page - doc.first_page];
    if (text && hasName(text)) throw refuse();
  }

  const masked = path.join(dir, `page-${page}-masked.png`);
  if (fs.existsSync(masked)) return masked;
  if (page === 1 && !noNameMask) {
    throw new Error("Page 1 has no name mask yet, so it cannot be sent to the AI. Set the name mask in Setup first.");
  }
  // Unmasked: where the paper's own PDF carries text, a name on this page stops it here.
  const ownPdf = pdfPath?.toLowerCase().endsWith(".pdf") && !docs.some((d) => d.file_path === pdfPath);
  const pdf = ownPdf ? resolveStoredPath(pdfPath) : null;
  if (pdf) {
    const text = extractPdfPageTexts(pdf)[page - 1];
    if (text && hasName(text)) throw refuse();
  }
  return plain;
}

function buildPrompt(args: {
  pseudonym: string;
  subjectNoun: string;
  questionNumber: string;
  page: number;
  boxed: boolean;
  diploma: boolean;
  already: string[];
}): string {
  const { pseudonym, subjectNoun, questionNumber, page, boxed, diploma, already } = args;
  const alreadyBlock =
    already.length > 0
      ? already.map((line, i) => `  ${i + 1}. ${line}`).join("\n")
      : "  (nothing has been read for this question yet)";
  return `You are transcribing part of a scanned ${subjectNoun} paper for student ${pseudonym}. The image is ${
    boxed ? `an ENLARGED part of page ${page}` : `page ${page}`
  } of the paper (read it with your Read tool).

The teacher has pointed here because the student's answer to QUESTION ${questionNumber} is written, or continues,
${boxed ? "in this part of the page" : "on this page"} instead of where the question is printed.

Your ONLY job is to faithfully reconstruct what the student wrote FOR QUESTION ${questionNumber} here.
You are NOT grading and you must NOT solve the problem yourself.

LINES ALREADY READ FOR THIS QUESTION (do not repeat them):
${alreadyBlock}

RULES — read carefully:
1. Transcribe the work as a list of short steps. Each step is one line of plain text or simple LaTeX-ish
   notation (e.g. "sin(x) = 3/5", "x^2 - 4 = 0", "area = 1/2 * b * h").
2. NEVER GUESS. If a symbol, digit or exponent is unreadable, do not infer what it "should" be: put a "[?]"
   placeholder where the unreadable part is, AND add an entry to "illegible": {stepIndex, note}. stepIndex is
   the 0-based index of that step in the steps you return.
3. Mark a step confident:true only if you can read every character in it.
4. ${
    boxed
      ? `The teacher drew this box around the answer, so take everything in it as belonging to question ${questionNumber},
   except writing plainly labelled as a different question.`
      : `The page may hold work for other questions too. Transcribe ONLY what belongs to question ${questionNumber}: work
   labelled with its number, or work that plainly carries on from the lines already read. If nothing here can be
   told to belong to it, return "found": false with no steps. Never include another question's work.`
  }
5. Do NOT include the student's name or any identifying text.
6. A line the student struck through is its own step, with the text prefixed "[crossed out] ".
7. A graph, diagram or table: a graph or diagram is ONE step in square brackets describing exactly what is
   shown; a table is one step per row with its columns separated by " | ". Describe only what is there.${
     diploma
       ? `
8. Where you can tell which part of the question a line answers, start the step with the part label, e.g. "(a)"
   or "(b)(ii)".`
       : ""
   }

Return ONLY strict JSON, one object exactly:
{ "found": <true|false>,
  "steps": [ { "text": "<string>", "confident": <true|false> } ],
  "illegible": [ { "stepIndex": <number>, "note": "<string>" } ] }
No prose, no code fences — just the JSON object.`;
}

/**
 * Reads one question's answer from a page the teacher pointed at — the whole page,
 * or a box she drew on it — and adds the lines to that question, waiting for her to
 * keep or remove them. Nothing else on the paper is read again, and no mark changes.
 *
 * `current` is the question's lines as the review screen has them, so an edit that
 * has not reached the database yet is not lost.
 */
export async function readQuestionFromPage(args: {
  submissionId: number;
  questionId: number;
  page: number;
  rect?: PageRect | null;
  current?: TranscriptQuestion | null;
}): Promise<ReadFromPageResult> {
  const submission = getSubmission(args.submissionId);
  if (!submission) throw new Error("Submission not found.");
  if (submission.student_id == null) throw new Error("This paper has no student assigned yet.");
  const student = getStudent(submission.student_id);
  if (!student) throw new Error("Student not found.");
  const assessment = getAssessment(submission.assessment_id);
  const question = getQuestion(args.questionId);
  if (!assessment || !question || question.assessment_id !== assessment.id) {
    throw new Error("That question does not belong to this paper.");
  }
  const page = Math.trunc(args.page);
  if (!Number.isInteger(page) || page < 1) throw new Error("Choose a page.");

  const forbiddenNames = getForbiddenNames(student.class_id);
  const image = pageImageToSend({
    submissionId: submission.id,
    page,
    noNameMask: !!assessment.no_name_mask,
    pdfPath: submission.pdf_path,
    forbiddenNames,
  });

  const stored = getTranscript(submission.id, question.id)?.content;
  const base: TranscriptQuestion =
    args.current && Array.isArray(args.current.steps) && Array.isArray(args.current.illegible)
      ? args.current
      : (stored ?? emptyTranscript(question.number));

  const rect = usableRect(args.rect);
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "feedback-assistant-page-"));
  try {
    let send = image;
    if (rect) {
      // Cut from the page as it would be sent (mask included), enlarged.
      send = path.join(work, "part-1.png");
      await cropPageRegion({ pngPath: image, rect, outPath: send });
    }
    const raw = await runClaudeJson<{ found?: unknown; steps?: unknown; illegible?: unknown }>({
      purpose: "transcribe-page",
      prompt: buildPrompt({
        pseudonym: student.pseudonym,
        subjectNoun: wordingFor(subjectKeyOf(assessment)).noun,
        questionNumber: question.number,
        page,
        boxed: !!rect,
        diploma: assessment.programme === "DP",
        already: base.steps.filter((s) => !s.omitted && s.text.trim() !== "").map((s) => s.text),
      }),
      imagePaths: [send],
      forbiddenNames,
    });

    const steps: ReadStep[] = [];
    const kept = new Map<number, number>();
    if (raw && raw.found !== false && Array.isArray(raw.steps)) {
      raw.steps.forEach((item, i) => {
        if (!item || typeof item !== "object") return;
        const r = item as Record<string, unknown>;
        const text = scrubOutput(String(r.text ?? "").trim(), forbiddenNames).text;
        if (!text) return;
        kept.set(i, steps.length);
        steps.push({ text, confident: r.confident === true && !text.includes("[?]") });
      });
    }
    const flags: ReadFlag[] = [];
    if (raw && Array.isArray(raw.illegible)) {
      for (const item of raw.illegible) {
        if (!item || typeof item !== "object") continue;
        const r = item as Record<string, unknown>;
        const at = kept.get(Number(r.stepIndex));
        if (at === undefined) continue;
        flags.push({ stepIndex: at, note: scrubOutput(String(r.note ?? "").trim(), forbiddenNames).text });
      }
    }
    if (steps.length === 0) return { added: 0, content: base };

    const content = appendFromPage(base, page, steps, flags);
    upsertTranscript({ submission_id: submission.id, question_id: question.id, content });
    return { added: steps.length, content };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
