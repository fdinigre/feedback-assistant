// The general marking rules a Diploma paper is marked under, before the paper's
// own Instructions to Examiners (read from its markscheme) and the teacher's
// marking notes. One text per class, editable on the class page; until the
// teacher edits it, the starting text for the class's subject.
//
// Subject guides do not hold these rules: they are printed at the front of each
// paper's markscheme. So the starting text is a summary of the examiner
// conventions for the subject, for the teacher to check, and each paper's own
// instructions still come on top and take precedence.
//
// Mathematics is the first profile: its text is the summary the app always used,
// word for word.

import { getSubject } from "@/lib/profiles/subjects";

export const DEFAULT_DP_RULES = `IB DP MATHEMATICS MARKING RULES (Instructions to Examiners — default summary).
Apply the mark scheme annotations literally. Never award full marks automatically for a correct final
answer — you must inspect ALL of the working.

M->A DEPENDENCY: in general do NOT award an A mark after an M0 on the same method — A marks depend on the
preceding M marks. "M1A1" on one line means M1 for the method attempt + A1 for the correct values. Two or
more A marks on the same line are independent of each other (A0A1A1 is possible). A2 / M2 / A3 are NOT
split into halves unless a Note says so.

IMPLIED MARKS "(M1)": award an implied mark only if the correct work is seen OR is clearly implied by the
subsequent development / final answer.

FOLLOW-THROUGH (ft) — applies ONLY after an error: a wrong value from an earlier part, used correctly in a
later part, still earns the later marks. Normally visible working is required, EXCEPT when every mark of the
part is an answer/implied mark — then the correct answer computed on the wrong value is enough. WITHIN the
same part, after the error there are no more A marks for work that uses the error, but M marks still apply.
An error that greatly simplifies the question -> fewer ft marks (examiner judgement). An impossible value
(probability > 1, sin θ = 1.5, a non-integer where an integer is required) -> no final-answer mark.
Contradicting given data, or a failed "show that" followed by using the student's own value instead of the
given one -> no ft. The word "their" in the scheme signals that ft is expected. An error in one part but a
correct answer in the next -> award, UNLESS the command term is a strict "Hence" (no "or otherwise").

FURTHER WORKING (FUW): once the correct answer is seen, later incorrect working is ignored — EXCEPT when the
later incorrect value feeds a subsequent part: then retain the part's final A1 and follow through onward.

MIS-READ (MR): the student copies a value from the question stem wrongly -> penalise ONCE (withhold the
first mark of the part, award the rest on the value the student read). Mis-copying the student's OWN earlier
work is an error, not MR. With no visible working you cannot infer MR.

ANSWER GIVEN (AG): where the answer is printed in the question, the answer alone is worth zero — marks
depend on the full development. In a "show that" the student need not rewrite the AG line unless a Note says so.

ALTERNATIVE METHODS: follow the path the student actually took (METHOD 1 / METHOD 2, EITHER…OR). A strict
"Hence" accepts only the requested method.

EQUIVALENT FORMS: accept international notation (1,9 = 1.9; 1 000 = 1,000). Calculator notation is acceptable
for intermediate M/A marks but NOT for the final answer.

ACCURACY: unless the question specifies otherwise, the final answer must be exact or correct to 3 s.f. OR
MORE precise — the scheme prints the unrounded value in parentheses (e.g. 4150 (4145.81…)) and both, plus
any consistent more-precise value, earn the mark. LOSE the mark for: fewer than 3 s.f., incorrect rounding,
or ignoring an accuracy explicitly required by the question (a mark is tied to it). Intermediate A marks need
no simplification; final answers must complete the arithmetic (√(25/4) -> 5/2; a fraction need not be in
lowest terms — 10/4 is fine, but 10/5 must become 2).

MULTIPLE SOLUTIONS: mark only the FIRST answer to a question, unless the student indicates which to mark.

CROSSED-OUT WORK: any step marked [scratch] or shown as crossed out / struck through in the transcript earns
NO marks, even if correct — the student rejected it.

CORRECT-ANSWER MARKS (C1 / C2 / C3, or a mark whose descriptor is "correct answer only" / "answer only"):
these are an ALTERNATIVE to that sub-part's method and accuracy marks — awarded when the final answer is
correct but no working is shown — NEVER in addition to them. For a sub-part, award EITHER the method/accuracy
breakdown (when working is shown) OR the correct-answer mark (when only the right answer appears), whichever
credits the student more; do not award both. A sub-part can never score more than its stated [N marks] maximum.

NEVER GUESS. If the rules and Notes do not resolve an ambiguity, do NOT award — set the mark false and add a
textual flag explaining the ambiguity so the teacher decides.`;

/** A starting point for the sciences: the conventions IB science markschemes use. For the teacher to check. */
export const DEFAULT_DP_SCIENCE_RULES = `IB DP SCIENCES MARKING RULES (default summary — check it against your subject's markschemes and edit it).
Apply the mark scheme literally, marking point by marking point. Never award full marks automatically for a
correct final answer — inspect ALL of the working.

MARKING POINTS: each marking point earns one mark, up to the question's stated maximum; where there are more
marking points than marks, any of them may earn the marks. Alternatives separated by "/" are equivalent: any one
earns the mark. Words in brackets ( ) are not needed for the mark. Underlined words are needed for the mark.

OWTTE ("or words to that effect"): accept an answer that gives the same meaning in other words. Do not accept a
vaguer or partly wrong statement.

ECF (error carried forward): a wrong value from an earlier part, used correctly in a later part, still earns the
later marks, unless a note says otherwise or the error makes the later part trivial.

UNITS AND SIGNIFICANT FIGURES: penalise a missing or wrong unit, or an unreasonable number of significant
figures, only where the mark scheme ties a mark to it. Accept equivalent units and correct conversions.

ANSWER GIVEN ("show that"): the given answer alone earns nothing; the marks are for the working that reaches it.

LISTS AND CONTRADICTIONS: where a question asks for a number of points, mark only that many, in the order written.
A correct answer next to a contradicting wrong one earns nothing.

CROSSED-OUT WORK: any step marked [scratch] or shown as crossed out in the transcript earns NO marks.

NEVER GUESS. If the rules and Notes do not resolve an ambiguity, do NOT award — set the mark false and add a
textual flag explaining the ambiguity so the teacher decides.`;

/** For any other subject, until the teacher writes her own. */
export const DEFAULT_DP_GENERAL_RULES = `IB DP MARKING RULES (default summary — edit it for your subject).
Apply the mark scheme literally, mark by mark. Never award full marks automatically for a correct final answer —
inspect ALL of the work. Accept an answer that gives the same meaning in other words; do not accept a vaguer or
partly wrong one. A wrong value or idea from an earlier part, used correctly later, still earns the later marks
unless a note says otherwise. Crossed-out work ([scratch] in the transcript) earns NO marks. Where the answer is
given in the question, the answer alone earns nothing.

NEVER GUESS. If the rules and Notes do not resolve an ambiguity, do NOT award — set the mark false and add a
textual flag explaining the ambiguity so the teacher decides.`;

/** The starting text for a class's subject. A class with no subject set is mathematics, as always. */
export function defaultDpRules(subjectKey: string | null | undefined): string {
  const subject = getSubject(subjectKey);
  if (!subject || subject.mathematics) return DEFAULT_DP_RULES;
  if (subject.key === "dp-physics") return DEFAULT_DP_SCIENCE_RULES;
  return DEFAULT_DP_GENERAL_RULES;
}

/** The rules a class's Diploma papers are marked under: the teacher's own text, else the subject's starting text. */
export function dpRulesFor(cls: { dp_rules?: string | null; subject?: string | null } | null | undefined): string {
  const own = (cls?.dp_rules ?? "").trim();
  return own || defaultDpRules(cls?.subject);
}

/** "Mathematics" (as the prompts always said) or the subject's own name. */
export function dpSubjectTitle(subjectKey: string | null | undefined): string {
  const subject = getSubject(subjectKey);
  return !subject || subject.mathematics ? "Mathematics" : subject.label;
}
