// No server imports: the upload panel and the review screen label differences with this.

/** The evidence line on a mark the teacher entered herself for a question the app never marked. */
export const HAND_MARK_EVIDENCE =
  "Mark entered from the teacher's marks sheet; the app did not mark this question.";

/** Whether a grading's mark is the teacher's own, entered by hand, with no reading by the app behind it. */
export function isHandMark(evidence: string | null | undefined): boolean {
  return (evidence ?? "").startsWith("Mark entered from the teacher's marks sheet");
}

/** A criterion level the teacher set, or that was worked out from her own marks, with no judgement by the app. */
export function isTeacherSetLevel(evidence: string | null | undefined): boolean {
  const e = evidence ?? "";
  return e.startsWith("Set by you;") || e.startsWith("Worked out from ");
}

/** A markscheme part as a teacher writes it in a heading: "a" -> "a", "b.ii" -> "b(ii)". */
export function partDisplay(part: string): string {
  if (!part) return "";
  const m = part.match(/^([a-z]?)[.(\s]*([ivx]+)?\)?$/i);
  if (!m) return part;
  return `${m[1].toLowerCase()}${m[2] ? `(${m[2].toLowerCase()})` : ""}`;
}

/** "Q1", "Q1a", "Q5b(ii)" — what a column on the teacher's sheet would be headed. */
export function sheetQuestionLabel(questionNumber: string, part: string): string {
  return `Q${questionNumber}${partDisplay(part)}`;
}
