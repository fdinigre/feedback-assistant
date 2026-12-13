import type { IllegibleFlag, TranscriptQuestion } from "@/lib/types";
import { flagBlocks } from "@/lib/submissions/review-state";

// The second, closer look at a part the first reading could not make out — the
// parts with no AI call in them, so they can be checked on their own.
//
// The first reading sees a whole page at once. A faint digit or a cramped exponent
// is a few pixels at that size. Before the teacher is asked, the app cuts out the
// area around each unreadable part, enlarged, and asks for that one line again.
// What is read then replaces the "[?]"; what still cannot be read stays as it was.
// It never guesses either: the same rule as the first reading.

/** The part of a page to enlarge: fractions of its width and height. */
export type CropRect = { left: number; top: number; width: number; height: number };

/** Wide enough for a whole written line, tall enough to forgive a position that is a little off. */
export const CROP_WIDTH = 0.62;
export const CROP_HEIGHT = 0.2;

const clamp01 = (n: number) => Math.max(0, Math.min(1, n));

/** The area around a point, kept inside the page. */
export function cropRectAround(x: number, y: number): CropRect {
  const left = Math.max(0, Math.min(1 - CROP_WIDTH, clamp01(x) - CROP_WIDTH / 2));
  const top = Math.max(0, Math.min(1 - CROP_HEIGHT, clamp01(y) - CROP_HEIGHT / 2));
  return { left, top, width: CROP_WIDTH, height: CROP_HEIGHT };
}

/** A position the first reading gave that can be used: an image number and a point on it. */
export function flagLocation(flag: IllegibleFlag, imageCount: number): { page: number; x: number; y: number } | null {
  const { page, x, y } = flag;
  if (typeof page !== "number" || !Number.isInteger(page) || page < 1 || page > imageCount) return null;
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  if (x < 0 || x > 1 || y < 0 || y > 1) return null;
  return { page, x, y };
}

export type RereadTarget = {
  questionId: number;
  questionNumber: string;
  flagIndex: number;
  stepIndex: number;
  /** The line as first read, with its "[?]". */
  text: string;
  note: string;
  before: string | null;
  after: string | null;
  page: number;
  x: number;
  y: number;
};

/** Every unreadable part still open on a paper that the first reading located. */
export function rereadTargets(
  transcripts: { question_id: number; content: TranscriptQuestion }[],
  imageCount: number
): RereadTarget[] {
  const targets: RereadTarget[] = [];
  for (const t of transcripts) {
    const seenSteps = new Set<number>();
    t.content.illegible.forEach((flag, flagIndex) => {
      if (!flagBlocks(t.content, flag) || seenSteps.has(flag.stepIndex)) return;
      const where = flagLocation(flag, imageCount);
      if (!where) return;
      seenSteps.add(flag.stepIndex);
      const steps = t.content.steps;
      const neighbour = (from: number, dir: 1 | -1): string | null => {
        for (let i = from + dir; i >= 0 && i < steps.length; i += dir) if (!steps[i].omitted) return steps[i].text;
        return null;
      };
      targets.push({
        questionId: t.question_id,
        questionNumber: t.content.questionNumber,
        flagIndex,
        stepIndex: flag.stepIndex,
        text: steps[flag.stepIndex].text,
        note: flag.note,
        before: neighbour(flag.stepIndex, -1),
        after: neighbour(flag.stepIndex, 1),
        ...where,
      });
    });
  }
  return targets;
}

/** The prompt for one batch of enlarged parts; item n goes with the nth image. */
export function buildRereadPrompt(subjectNoun: string, targets: RereadTarget[]): string {
  const items = targets
    .map((t, i) => {
      const lines = [
        `ITEM ${i + 1} (image page-${i + 1}.png) — question ${t.questionNumber}`,
        `  The line as first read: ${JSON.stringify(t.text)}`,
        t.note ? `  What the first reader said: ${JSON.stringify(t.note)}` : null,
        t.before !== null ? `  The line before it: ${JSON.stringify(t.before)}` : null,
        t.after !== null ? `  The line after it: ${JSON.stringify(t.after)}` : null,
      ];
      return lines.filter(Boolean).join("\n");
    })
    .join("\n\n");
  return `You are taking a second, closer look at parts of a student's handwritten ${subjectNoun} work that could not be
read the first time. Each image is an ENLARGED part of one page (read the images with your Read tool). The
images are numbered in the same order as the items below.

For each item you are given one line as it was first read, with "[?]" where a part could not be read, and
the lines before and after it so you can find it. The enlarged image will usually show other lines too:
read ONLY the line asked for.

RULES:
1. NEVER GUESS. Do not work out what the unreadable part "should" be from the mathematics, the question, the
   neighbouring lines or what would make the answer right. Write only what is on the page.
2. If, in the enlarged image, you can now read EVERY character of the line, give the whole line with the
   "[?]" replaced by what is written, and set "readable": true. Keep the rest of the line as first read
   unless the enlarged image clearly shows a character was misread, and keep any prefix such as "(a)".
3. If any part is still unreadable, or you cannot find the line in the image, set "readable": false and
   "text": "". That is a correct answer and far better than a guess.
4. If the enlarged image shows the line was struck through, give it with the prefix "[crossed out] ".
5. Do NOT include the student's name or any identifying text.

${items}

Return ONLY strict JSON: an array with one object per item, each exactly:
{ "item": <the item number>, "readable": <true|false>, "text": "<the whole line, or empty>" }
No prose, no code fences.`;
}

export type RereadAnswer = { item?: unknown; readable?: unknown; text?: unknown };

/** The line a second look gave, when it can stand in for the first: read in full, with nothing left open. */
export function usableReread(answer: RereadAnswer | undefined): string | null {
  if (!answer || answer.readable !== true || typeof answer.text !== "string") return null;
  const text = answer.text.trim();
  if (text === "" || text.includes("[?]")) return null;
  return text;
}

/**
 * Puts a second reading in place of the first. The line then reads in full, so it
 * stops waiting for the teacher; its flag stays, saying where the text came from
 * and keeping the first reading, so the review page can show it as worth a glance.
 */
export function applyReread(t: TranscriptQuestion, flagIndex: number, text: string): TranscriptQuestion {
  const flag = t.illegible[flagIndex];
  if (!flag) return t;
  const first = t.steps[flag.stepIndex]?.text;
  if (first === undefined) return t;
  return {
    ...t,
    steps: t.steps.map((s, i) => (i === flag.stepIndex ? { ...s, text, confident: false } : s)),
    illegible: t.illegible.map((f) =>
      f.stepIndex === flag.stepIndex && f.resolvedText === undefined
        ? { ...f, note: `Read on a second, closer look. At first: ${f.note || "a part could not be read"}`, reread: { first } }
        : f
    ),
  };
}
