// How marking differs from one subject to the next: the words the prompts use,
// and which criteria are judged against descriptors.
//
// Mathematics is the first profile and the reference. Its words are exactly the
// ones the prompts always carried, so a mathematics class (or a class with no
// subject set) sends the AI the same text it did before subjects existed.

import { usesLevelThresholds } from "@/lib/assessment/bands";
import type { AssessmentRow, Criterion } from "@/lib/types";
import { criterionNames, getSubject } from "./subjects";

export type SubjectWording = {
  /** True for mathematics and for a class with no subject: the original prompts, word for word. */
  mathematics: boolean;
  /** "an MYP ___ assessment" */
  noun: string;
  /** "how the ___ is communicated", "an MYP ___ student" */
  short: string;
  /** "___ validity", "___ correctness" */
  adjective: string;
  /** "even if it is ___ correct" */
  adverb: string;
};

const MATHEMATICS: SubjectWording = {
  mathematics: true,
  noun: "mathematics",
  short: "maths",
  adjective: "mathematical",
  adverb: "mathematically",
};

const SCIENCES: SubjectWording = {
  mathematics: false,
  noun: "sciences",
  short: "science",
  adjective: "scientific",
  adverb: "scientifically",
};

export function wordingFor(subjectKey: string | null | undefined): SubjectWording {
  const subject = getSubject(subjectKey);
  if (!subject || subject.mathematics) return MATHEMATICS;
  if (subject.key === "myp-sciences" || subject.key === "dp-physics") return SCIENCES;
  const name = subject.label.toLowerCase();
  return { mathematics: false, noun: name, short: name, adjective: "academic", adverb: "otherwise" };
}

/** "Criterion B (Inquiring and designing)" for a named subject; plain "Criterion B" for mathematics, as before. */
export function criterionLabel(subjectKey: string | null | undefined, criterion: string): string {
  if (wordingFor(subjectKey).mathematics) return `Criterion ${criterion}`;
  const name = (criterionNames(subjectKey) as Record<string, string>)[criterion];
  return name ? `Criterion ${criterion} (${name})` : `Criterion ${criterion}`;
}

type ForCriteria = Pick<AssessmentRow, "criteria"> &
  Partial<Pick<AssessmentRow, "assessment_type" | "a_by_descriptors">>;

/**
 * Mathematics judges Criterion C (Communicating) inside the points marking, from
 * the quality of the working. In every other subject C is a criterion like the
 * rest, judged against its descriptors.
 */
export function communicationInPointsMarking(assessment: ForCriteria, subjectKey: string | null | undefined): boolean {
  return wordingFor(subjectKey).mathematics && assessment.criteria.includes("C");
}

/**
 * The criteria of a test or task whose level the AI judges against a rubric or
 * band descriptors in a call of their own. Criterion A is one of them only when
 * its level does not come from points and thresholds.
 */
export function criteriaJudgedOnRubric(assessment: ForCriteria, subjectKey: string | null | undefined): Criterion[] {
  const maths = wordingFor(subjectKey).mathematics;
  return assessment.criteria.filter((c) => {
    if (c === "A") return !usesLevelThresholds(assessment);
    if (c === "C") return !maths;
    return true;
  });
}

/** The criteria a rubric can be written for in setup: the ones above, plus mathematics' Criterion C. */
export function criteriaWithRubric(assessment: ForCriteria): Criterion[] {
  return assessment.criteria.filter((c) => c !== "A" || !usesLevelThresholds(assessment));
}
