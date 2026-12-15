/**
 * Transcription warnings that name one question ("Question 7 not found in scan —
 * possible missing page", "Question 7: transcribed as sub-parts …"). They are
 * stored on the submission when the paper is read, so a question removed from the
 * setup afterwards left its warning behind, sending the teacher to look for a page
 * for a question that does not exist.
 */
const QUESTION_WARNING = /^Question (.+?)(?: not found in scan — | not found, but sub-parts |: transcribed as sub-parts )/;

/** The question number a transcription warning is about, or null for any other warning. */
export function questionOfWarning(warning: string): string | null {
  const m = warning.match(QUESTION_WARNING);
  return m ? m[1].trim() : null;
}

/**
 * Keeps every warning except those about a question that is no longer in the
 * assessment's setup. Warnings that name no question are always kept.
 */
export function warningsForCurrentQuestions(
  warnings: string[] | null | undefined,
  questionNumbers: string[]
): string[] {
  const current = new Set(questionNumbers.map((n) => n.trim()));
  return (warnings ?? []).filter((w) => {
    const q = questionOfWarning(w);
    return q === null || current.has(q);
  });
}

/** The warnings with one of them taken out (the teacher dismissed it). */
export function withoutWarning(warnings: string[] | null | undefined, dismissed: string): string[] {
  return (warnings ?? []).filter((w) => w !== dismissed);
}
