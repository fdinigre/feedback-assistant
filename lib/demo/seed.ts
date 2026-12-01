import "server-only";

import {
  deleteClassCascade,
  getAppSetting,
  insertAssessment,
  insertClass,
  insertQuestion,
  insertStudent,
  insertSubmission,
  insertWorkedSolution,
  listClasses,
  setAppSetting,
  updateAssessment,
  upsertCriterionLevel,
  upsertGrading,
  upsertLevelThreshold,
  upsertReport,
  upsertTranscript,
} from "@/lib/db/queries";
import type { LevelBand, ReportSections } from "@/lib/types";

/**
 * A demo class a new teacher can click through before trusting the app with a
 * real one: six invented students and one test that is already set up, marked
 * and part-way through review. Nothing here is sent to an AI and nobody in it is
 * real — every name says "Demo". Removing it deletes exactly this class and what
 * hangs off it.
 */

export const DEMO_CLASS_SETTING = "demo_class_id";
export const DEMO_CLASS_NAME = "Demo class (sample data)";

const QUESTIONS: { number: string; max: number; band: LevelBand; asks: string }[] = [
  { number: "1", max: 2, band: "1-2", asks: "State the unit of force." },
  { number: "2", max: 3, band: "1-2", asks: "Label the forces on a book resting on a table." },
  { number: "3", max: 4, band: "3-4", asks: "Calculate the net force on a 2 kg trolley." },
  { number: "4", max: 4, band: "3-4", asks: "Find the acceleration of the trolley." },
  { number: "5", max: 5, band: "5-6", asks: "Explain why the parachutist reaches a steady speed." },
  { number: "6", max: 6, band: "7-8", asks: "Design a fair test of how mass affects acceleration." },
];

const THRESHOLDS: { level: number; min: number }[] = [
  { level: 1, min: 1 }, { level: 2, min: 4 },
  { level: 3, min: 3 }, { level: 4, min: 6 },
  { level: 5, min: 2 }, { level: 6, min: 4 },
  { level: 7, min: 3 }, { level: 8, min: 5 },
];

type Pupil = {
  name: string;
  /** Points per question as the first pass gave them. */
  proposed: number[];
  /** Where the stricter pass gave less: question index -> its points and its argument. */
  stricter?: Record<number, { points: number; argument: string }>;
  level: number;
  approved: boolean;
};

const PUPILS: Pupil[] = [
  { name: "Demo Student Amira", proposed: [2, 3, 3, 3, 3, 2], level: 5, approved: true },
  { name: "Demo Student Bruno", proposed: [2, 3, 4, 4, 4, 4], level: 7, approved: true },
  {
    name: "Demo Student Chen",
    proposed: [2, 2, 3, 3, 2, 1],
    stricter: { 3: { points: 2, argument: "The final answer has no unit and the substitution step is skipped." } },
    level: 4,
    approved: false,
  },
  { name: "Demo Student Dalia", proposed: [2, 3, 4, 3, 4, 3], level: 6, approved: false },
  { name: "Demo Student Emeka", proposed: [1, 2, 2, 1, 0, 0], level: 2, approved: false },
  {
    name: "Demo Student Farah",
    proposed: [2, 3, 3, 4, 3, 3],
    stricter: { 4: { points: 2, argument: "Says the forces balance but does not say why air resistance grows with speed." } },
    level: 6,
    approved: false,
  },
];

function report(p: Pupil): ReportSections {
  const strong = p.level >= 5;
  return {
    dataCorrelation: null,
    strengths: [
      "Force diagrams are clear and every arrow is labelled.",
      strong ? "The right equation is chosen each time and the working is easy to follow." : "The unit of force is recalled correctly.",
    ],
    areasForImprovement: [
      "Units are missing from some final answers.",
      strong ? "The explanation of steady speed stops before saying why the forces balance." : "The net force and acceleration calculations stop after the first step.",
    ],
    actionableSteps: [
      "Redo questions 3 and 4, writing the unit beside every number.",
      "Rewrite the answer to question 5 in three sentences: what changes, why, and what happens then.",
    ],
    feedbackComment:
      "What went well: your force diagrams are clear. What to work on: units and finishing each calculation. Your next steps: redo questions 3 and 4 with units, then rewrite question 5.",
  };
}

/** The demo class's id, if it is loaded and still exists. */
export function demoClassId(): number | null {
  const stored = Number(getAppSetting(DEMO_CLASS_SETTING) ?? "");
  if (!stored) return null;
  return listClasses().some((c) => c.id === stored) ? stored : null;
}

/** Creates the demo class, or returns the one already there. */
export function loadDemo(): number {
  const existing = demoClassId();
  if (existing !== null) return existing;

  const cls = insertClass({ name: DEMO_CLASS_NAME, grade: 9, programme: "MYP", course: "Sciences (demo)", subject: "myp-sciences" });
  const assessment = insertAssessment({
    title: "Demo: Forces and motion test",
    class_id: cls.id,
    grade: 9,
    criteria: ["A"],
  });
  // There are no scans behind the demo, so there is no name to hide.
  updateAssessment(assessment.id, { no_name_mask: true });
  for (const t of THRESHOLDS) {
    upsertLevelThreshold({ assessment_id: assessment.id, level: t.level, min_points: t.min });
  }
  insertWorkedSolution({
    assessment_id: assessment.id,
    content: QUESTIONS.map((q) => `Question ${q.number} (${q.max} points): ${q.asks}`).join("\n"),
  });
  const questions = QUESTIONS.map((q) =>
    insertQuestion({ assessment_id: assessment.id, number: q.number, max_points: q.max, level_band: q.band })
  );

  for (const p of PUPILS) {
    const pupil = insertStudent({ class_id: cls.id, name: p.name });
    const submission = insertSubmission({
      assessment_id: assessment.id,
      student_id: pupil.id,
      status: p.approved ? "reviewed" : "graded",
    });
    questions.forEach((q, i) => {
      const proposed = p.proposed[i];
      const strict = p.stricter?.[i];
      upsertTranscript({
        submission_id: submission.id,
        question_id: q.id,
        content: {
          questionNumber: q.number,
          steps: proposed === 0 ? [] : [{ text: `(Demo) the student's working for question ${q.number}.`, confident: true }],
          illegible: [],
          blank: proposed === 0,
        },
      });
      upsertGrading({
        submission_id: submission.id,
        question_id: q.id,
        content: {
          questionNumber: q.number,
          proposedPoints: proposed,
          conservativePoints: strict ? strict.points : proposed,
          finalPoints: p.approved ? proposed : null,
          evidence:
            proposed === 0
              ? "Left blank."
              : proposed === QUESTIONS[i].max
                ? "Full working shown and the answer is correct."
                : "The method is right; a step or a unit is missing.",
          followThrough: false,
          conservativeArgument: strict ? strict.argument : null,
        },
      });
    });
    upsertCriterionLevel({
      submission_id: submission.id,
      criterion: "A",
      level_proposed: p.level,
      level_conservative: p.stricter ? Math.max(0, p.level - 1) : p.level,
      level_final: p.approved ? p.level : null,
      evidence: "From the points earned in each band of questions.",
    });
    upsertReport({ submission_id: submission.id, sections: report(p), status: p.approved ? "approved" : "draft" });
  }

  setAppSetting(DEMO_CLASS_SETTING, String(cls.id));
  return cls.id;
}

/** Removes the demo class and everything under it. Does nothing if it is not loaded. */
export function removeDemo(): void {
  const id = demoClassId();
  if (id !== null) deleteClassCascade(id);
  setAppSetting(DEMO_CLASS_SETTING, "");
}
