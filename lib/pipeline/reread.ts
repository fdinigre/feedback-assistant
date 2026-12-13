import "server-only";

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { listSubmissionDocuments, listTranscripts, upsertTranscript } from "@/lib/db/queries";
import { resolveStoredPath } from "@/lib/assessment/file-paths";
import { cropPageRegion, pdfPageCount } from "@/lib/pdf";
import { scrubOutput } from "@/lib/pipeline/guards";
import { runClaudeJson } from "@/lib/pipeline/run";
import {
  applyReread,
  buildRereadPrompt,
  cropRectAround,
  rereadTargets,
  usableReread,
  type RereadAnswer,
  type RereadTarget,
} from "@/lib/pipeline/reread-core";
import type { AssessmentRow, SubmissionRow } from "@/lib/types";

/** Enlarged parts sent in one request; a paper with more is read in several requests at once. */
const PARTS_PER_REQUEST = 8;

export type RereadResult = { tried: number; read: number };

/**
 * The paper's own PDF, when its pages are exactly the stored page images — so page
 * N of one is page N of the other and can be drawn again at a higher resolution.
 * A paper with files added to it mixes sources; those are cut from the stored pages.
 */
function sharperSource(submission: SubmissionRow, pagesDirectory: string): string | null {
  if (!submission.pdf_path?.toLowerCase().endsWith(".pdf")) return null;
  const pdf = resolveStoredPath(submission.pdf_path);
  if (!pdf) return null;
  if (listSubmissionDocuments(submission.id).some((d) => d.file_path !== submission.pdf_path)) return null;
  try {
    const stored = fs.readdirSync(pagesDirectory).filter((f) => /^page-\d+\.png$/.test(f)).length;
    return pdfPageCount(pdf) === stored ? pdf : null;
  } catch {
    return null;
  }
}

/**
 * A second, closer look at every part the first reading could not make out, before
 * the teacher is asked. `imagePaths` are the pages exactly as they were sent for
 * the first reading (masked where a mask applies), in the same order.
 *
 * Only the enlarged parts are sent, cut from those same pages — or drawn again
 * from the PDF with the same name masks blacked out first — so nothing leaves the
 * machine that the first reading did not already send.
 */
export async function rereadUnreadable(args: {
  submission: SubmissionRow;
  assessment: AssessmentRow;
  imagePaths: string[];
  forbiddenNames: string[];
  subjectNoun: string;
}): Promise<RereadResult> {
  const { submission, assessment, imagePaths, forbiddenNames, subjectNoun } = args;
  if (imagePaths.length === 0) return { tried: 0, read: 0 };
  const targets = rereadTargets(listTranscripts(submission.id), imagePaths.length);
  if (targets.length === 0) return { tried: 0, read: 0 };

  const pdf = sharperSource(submission, path.dirname(imagePaths[0]));
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "feedback-assistant-reread-"));
  try {
    const crops: { target: RereadTarget; file: string }[] = [];
    for (const [i, target] of targets.entries()) {
      const pngPath = imagePaths[target.page - 1];
      const base = path.basename(pngPath);
      const pageNumber = Number(/^page-(\d+)/.exec(base)?.[1]);
      const masked = base.endsWith("-masked.png");
      const masks = assessment.name_masks.filter((m) => m.page === pageNumber);
      // A masked page is only drawn again when its mask is known; otherwise the
      // stored, already-masked page is the one that is cut.
      const drawAgain = pdf && Number.isInteger(pageNumber) && (!masked || masks.length > 0);
      const file = path.join(work, `part-${i + 1}.png`);
      try {
        await cropPageRegion({
          pngPath,
          rect: cropRectAround(target.x, target.y),
          outPath: file,
          ...(drawAgain ? { pdfPath: pdf, pageNumber, masks: masked ? masks : [] } : {}),
        });
        crops.push({ target, file });
      } catch {
        // A part that cannot be cut out simply keeps its first reading.
      }
    }
    if (crops.length === 0) return { tried: 0, read: 0 };

    const batches: { target: RereadTarget; file: string }[][] = [];
    for (let i = 0; i < crops.length; i += PARTS_PER_REQUEST) batches.push(crops.slice(i, i + PARTS_PER_REQUEST));
    const answers = await Promise.all(
      batches.map(async (batch) => {
        try {
          const raw = await runClaudeJson<RereadAnswer[]>({
            purpose: "transcribe-reread",
            prompt: buildRereadPrompt(subjectNoun, batch.map((b) => b.target)),
            imagePaths: batch.map((b) => b.file),
            forbiddenNames,
          });
          const list = Array.isArray(raw) ? raw : [];
          return batch.map((b, i) => ({ target: b.target, text: usableReread(list.find((a) => Number(a?.item) === i + 1)) }));
        } catch {
          return batch.map((b) => ({ target: b.target, text: null as string | null }));
        }
      })
    );

    // Applied to the transcripts as they stand now, one question at a time.
    let read = 0;
    const byQuestion = new Map(listTranscripts(submission.id).map((t) => [t.question_id, t.content]));
    for (const { target, text } of answers.flat()) {
      if (text === null) continue;
      const current = byQuestion.get(target.questionId);
      if (!current || current.steps[target.stepIndex]?.text !== target.text) continue;
      const next = applyReread(current, target.flagIndex, scrubOutput(text, forbiddenNames).text);
      byQuestion.set(target.questionId, next);
      upsertTranscript({ submission_id: submission.id, question_id: target.questionId, content: next });
      read++;
    }
    return { tried: crops.length, read };
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}
