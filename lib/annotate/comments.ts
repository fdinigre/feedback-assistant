// The comments for the annotated copy of a paper: the prompt that asks for them
// and the reading of the answer. Pure (no DB, no AI call) so it can be checked on
// its own; lib/pipeline/annotate.ts gathers the data and makes the call.

import type { AnnotationKind, PaperAnnotation } from "@/lib/annotate/annotated-paper";

export type AnnotateQuestion = {
  number: string;
  points: number;
  maxPoints: number;
  blank: boolean;
  /** The marker's reason for the mark: what the comment is built from. */
  evidence: string;
  /** The student's work as transcribed, which helps to find it on the page. */
  work: string;
};

export function buildAnnotatePrompt(args: {
  pseudonym: string;
  assessmentTitle: string;
  /** "mathematics" for a mathematics class or one with no subject. */
  subjectNoun: string;
  imageCount: number;
  questions: AnnotateQuestion[];
  /** The criterion levels with their evidence, or the score line for a points-only test. */
  levelBlock: string;
  /** The teacher's own instructions for this assessment's feedback, if any. */
  teacherInstructions: string | null;
  /**
   * For a Criterion B or D paper: the strands and what to write about them
   * (summaryPromptBlock). Left out, the prompt and the answer are as they always were.
   */
  summaryBlock?: string | null;
}): string {
  const { pseudonym, assessmentTitle, subjectNoun, imageCount, questions, levelBlock, teacherInstructions } = args;
  const summaryBlock = args.summaryBlock?.trim() || null;
  const questionBlock = questions
    .map(
      (q) =>
        `- Q${q.number} (${q.points}/${q.maxPoints})${q.blank ? " [BLANK — no work shown]" : ""}: ${q.evidence}` +
        (q.work.trim() ? `\n  The student's work as transcribed:\n${q.work.split("\n").map((l) => `    ${l}`).join("\n")}` : "")
    )
    .join("\n");
  return `You are writing the short comments a teacher puts in the margin of a marked ${subjectNoun} paper, for the
student to read. The paper is "${assessmentTitle}", by student ${pseudonym}. It has ALREADY been marked: the marks
and the marker's reasons are below. The ${imageCount} page image${imageCount === 1 ? "" : "s"} of the paper are provided (read them with your Read tool), numbered
1 to ${imageCount} in the order they are listed at the end.

You are NOT marking. Never change, question or re-derive a mark. Your two jobs are:
(1) for each question, turn the marker's reason into one brief comment addressed to the student;
(2) say where on the page the student's answer to that question is, so the comment can point at it.

THE MARKING, QUESTION BY QUESTION:
${questionBlock}

THE RESULT:
${levelBlock}
${teacherInstructions?.trim() ? `\nTHE TEACHER'S OWN INSTRUCTIONS FOR FEEDBACK ON THIS ASSESSMENT (follow them where they apply to short margin comments):\n${teacherInstructions.trim()}\n` : ""}
RULES FOR THE COMMENTS:
1. One comment per question listed above, in the same order. Add a SECOND comment for a question only when the
   answer has both something done well that is worth naming and something separate that fell short.
2. "kind" is one of:
   - "ok": the answer is right. The comment is a few words: "Correct.", "Clear working.", "Correct with reasons.",
     or names what was good ("Excellent: both limits of the model named.").
   - "improve": acceptable or partly right, but it could have been sharper or something was missing. Say what
     was missing.
   - "wrong": an error, a misreading, or a required part that is not there. Say what was wrong and what the
     right idea was.
3. Write to the student as "you", in plain words, as a teacher would write by hand. At most 8 words for "ok";
   at most 40 words for "improve" and "wrong", and shorter is better. Use the actual numbers and words from the
   student's work and the marker's reason, so the comment could only be about this answer.
4. Never mention marks, points, levels, bands, criteria or strands. Never use the student's name or "${pseudonym}".
   Do not start with "You". No greetings, no praise padding.
5. Say only what the marker's reason supports. If the reason is missing or says the teacher marked by hand, judge
   from the student's work and the mark: full marks is "ok" with "Correct."; otherwise say only what is plainly
   missing or wrong, and nothing you are unsure of.
6. THE PAPER IS FINISHED. The student cannot change this answer, so never tell them to do something to it: no
   instructions such as "Add the means", "Compare the ranges", "Say what is the same", "Remove 38 and
   recalculate". Say what the answer did or did not do, and what it should have done, in the past tense:
   "You disagreed but gave no numbers. The means (14.9 and 14.6) and the modes (12 and 15) were needed, and
   that the outlier 38 pulled Player One's mean up." Where the same thing will matter on later work, and only
   then, you may end with a few words for next time ("Next time, back a claim with numbers."). Do not put a
   "next time" on every comment.
7. A blank question gets one "wrong" comment saying, in a few words, what was asked for (e.g. "Not attempted:
   the median class was needed.").

RULES FOR THE POSITION:
8. "page" is the number of the image (1 to ${imageCount}) that holds the student's answer to that question.
9. "y" is how far down that page the student's OWN WRITING for that question begins: 0 is the top edge of the
   page, 1 is the bottom edge, 0.5 is the middle. Give two decimals. Look at the image itself: find the printed
   question, then the handwriting or typed answer under it, and give the height of its first line. For a blank
   question, give the height of the empty answer space.
10. Two comments for the same question share the same page and y.
11. Comments on one page must come in order down the page: a later question on the same page never has a smaller y.
${
  summaryBlock
    ? `
${summaryBlock}

Return ONLY strict JSON, one object exactly:
{ "comments": [ { "questionNumber": "<string>", "page": <integer>, "y": <number 0 to 1>, "kind": "ok" | "improve" | "wrong", "comment": "<string>" } ],
  "strands": [ { "key": "<the key in square brackets, e.g. d-i>", "why": "<string>" } ],
  "overall": "<string>" }
No prose, no code fences — just the JSON object.`
    : `
Return ONLY strict JSON: an array of objects, each exactly:
{ "questionNumber": "<string>", "page": <integer>, "y": <number 0 to 1>, "kind": "ok" | "improve" | "wrong", "comment": "<string>" }
No prose, no code fences — just the JSON array.`
}`;
}

const KINDS: AnnotationKind[] = ["ok", "improve", "wrong"];

/** Anything about marks or levels that slipped into a comment is not for the margin. */
const MARK_TALK = /\b\d+(?:\.\d+)?\s*\/\s*\d+\s*(?:marks?|points?)\b|\b(?:level|band)\s*\d\b/i;

/**
 * The AI's answer, made safe to store: only well-formed comments on questions the
 * paper has, each on a real page of the submission. `pageOfImage[i]` is the page
 * of the submission that image i+1 showed (pages marked as scratch are not sent,
 * so the two numberings can differ).
 */
export function readAnnotations(
  raw: unknown,
  args: {
    pageOfImage: number[];
    questionNumbers: string[];
    scrub: (text: string) => string;
  }
): PaperAnnotation[] {
  if (!Array.isArray(raw)) throw new Error("annotate: expected a JSON array of comments.");
  const known = new Map(args.questionNumbers.map((n) => [n.trim().toLowerCase(), n]));
  const out: PaperAnnotation[] = [];
  raw.forEach((item, i) => {
    if (!item || typeof item !== "object") return;
    const r = item as Record<string, unknown>;
    const number = known.get(String(r.questionNumber ?? "").trim().replace(/^q/i, "").toLowerCase());
    if (!number) return;
    const comment = args.scrub(String(r.comment ?? "").trim());
    if (!comment || MARK_TALK.test(comment)) return;
    const image = Math.round(Number(r.page));
    const index = Number.isFinite(image) ? Math.min(args.pageOfImage.length, Math.max(1, image)) - 1 : 0;
    const y = Number(r.y);
    out.push({
      id: `a${i + 1}`,
      questionNumber: number,
      page: args.pageOfImage[index] ?? 1,
      // A position given out of a hundred is still a position.
      y: Number.isFinite(y) ? Math.min(1, Math.max(0, y > 1 && y <= 100 ? y / 100 : y)) : 0.5,
      kind: KINDS.includes(r.kind as AnnotationKind) ? (r.kind as AnnotationKind) : "improve",
      comment,
    });
  });
  return out;
}

/** What the teacher saved from the page, checked the same way before it is stored. */
export function readSavedAnnotations(raw: unknown, pageCount: number): PaperAnnotation[] {
  if (!Array.isArray(raw)) throw new Error("Expected a list of comments.");
  const out: PaperAnnotation[] = [];
  raw.forEach((item, i) => {
    if (!item || typeof item !== "object") return;
    const r = item as Record<string, unknown>;
    const comment = String(r.comment ?? "").trim();
    if (!comment) return; // an emptied comment is a removed one
    const page = Math.round(Number(r.page));
    const y = Number(r.y);
    out.push({
      id: typeof r.id === "string" && r.id ? r.id : `t${i + 1}`,
      questionNumber: String(r.questionNumber ?? "").trim(),
      page: Number.isFinite(page) ? Math.min(Math.max(1, pageCount), Math.max(1, page)) : 1,
      y: Number.isFinite(y) ? Math.min(1, Math.max(0, y)) : 0.5,
      kind: KINDS.includes(r.kind as AnnotationKind) ? (r.kind as AnnotationKind) : "improve",
      comment,
    });
  });
  return out;
}
