// Subject profiles: what differs from one IB subject to the next. A class is
// given a subject, and the screens read the names from here instead of assuming
// mathematics.
//
// Only names and mark structure live here: criteria letters, their titles, the
// maximum marks. They are taken from the IB subject briefs and guides (see
// `source` on each profile); the level descriptors themselves are not copied in.
//
// A class with no subject set behaves exactly as the app always has: MYP
// mathematics names. That is deliberate — existing classes must not change.

import type { Programme } from "@/lib/types";

export type CriterionLetter = "A" | "B" | "C" | "D";

/** The internal assessment of a DP subject: its name, its criteria and their maximum marks. */
export type IaScheme = {
  name: string;
  criteria: { key: string; name: string; max: number }[];
  total: number;
};

export type SubjectProfile = {
  key: string;
  programme: Programme;
  /** As shown in the subject list. */
  label: string;
  /** MYP: the four criteria of the subject group, each on levels 1 to 8. */
  criteria?: Record<CriterionLetter, string>;
  /** DP: the subject's internal assessment. */
  ia?: IaScheme;
  /** Whether the app's mathematics checks (the IA maths check, maths error sorting) suit this subject. */
  mathematics: boolean;
  /** Where the names and marks were taken from, and which edition. */
  source: string;
};

const MYP_BRIEFS = "IB MYP subject briefs and school criteria overviews, checked November 2026";

export const SUBJECTS: SubjectProfile[] = [
  {
    key: "myp-mathematics",
    programme: "MYP",
    label: "Mathematics",
    criteria: {
      A: "Knowing and understanding",
      B: "Investigating patterns",
      C: "Communicating",
      D: "Applying mathematics in real-life contexts",
    },
    mathematics: true,
    source: MYP_BRIEFS,
  },
  {
    key: "myp-sciences",
    programme: "MYP",
    label: "Sciences",
    criteria: {
      A: "Knowing and understanding",
      B: "Inquiring and designing",
      C: "Processing and evaluating",
      D: "Reflecting on the impacts of science",
    },
    mathematics: false,
    source: MYP_BRIEFS,
  },
  {
    key: "myp-individuals-societies",
    programme: "MYP",
    label: "Individuals and societies",
    criteria: {
      A: "Knowing and understanding",
      B: "Investigating",
      C: "Communicating",
      D: "Thinking critically",
    },
    mathematics: false,
    source: MYP_BRIEFS,
  },
  {
    key: "myp-language-literature",
    programme: "MYP",
    label: "Language and literature",
    criteria: {
      A: "Analysing",
      B: "Organizing",
      C: "Producing text",
      D: "Using language",
    },
    mathematics: false,
    source: MYP_BRIEFS,
  },
  {
    key: "myp-language-acquisition",
    programme: "MYP",
    label: "Language acquisition",
    criteria: {
      A: "Listening",
      B: "Reading",
      C: "Speaking",
      D: "Writing",
    },
    mathematics: false,
    source: "IB MYP subject brief: Language acquisition, for use from 2020",
  },
  {
    key: "myp-arts",
    programme: "MYP",
    label: "Arts",
    criteria: {
      A: "Investigating",
      B: "Developing",
      C: "Creating or performing",
      D: "Evaluating",
    },
    mathematics: false,
    source: "IB MYP subject brief: Arts, for use from September 2022",
  },
  {
    key: "myp-design",
    programme: "MYP",
    label: "Design",
    criteria: {
      A: "Inquiring and analysing",
      B: "Developing ideas",
      C: "Creating the solution",
      D: "Evaluating",
    },
    mathematics: false,
    source: MYP_BRIEFS,
  },
  {
    key: "myp-phe",
    programme: "MYP",
    label: "Physical and health education",
    criteria: {
      A: "Knowing and understanding",
      B: "Planning for performance",
      C: "Applying and performing",
      D: "Reflecting and improving performance",
    },
    mathematics: false,
    source: MYP_BRIEFS,
  },
  {
    key: "dp-mathematics-ai",
    programme: "DP",
    label: "Mathematics: applications and interpretation",
    ia: {
      name: "Exploration",
      criteria: [
        { key: "A", name: "Presentation", max: 4 },
        { key: "B", name: "Mathematical communication", max: 4 },
        { key: "C", name: "Personal engagement", max: 3 },
        { key: "D", name: "Reflection", max: 3 },
        { key: "E", name: "Use of mathematics", max: 6 },
      ],
      total: 20,
    },
    mathematics: true,
    source: "The rubric already in the app (Exploration rubric SL v1.4)",
  },
  {
    key: "dp-physics",
    programme: "DP",
    label: "Physics",
    ia: {
      name: "Scientific investigation",
      criteria: [
        { key: "A", name: "Research design", max: 6 },
        { key: "B", name: "Data analysis", max: 6 },
        { key: "C", name: "Conclusion", max: 6 },
        { key: "D", name: "Evaluation", max: 6 },
      ],
      total: 24,
    },
    mathematics: false,
    source: "DP Physics guide, first assessment 2025 (criteria and marks as reported by several revision sites; to confirm against the guide)",
  },
];

const BY_KEY = new Map(SUBJECTS.map((s) => [s.key, s]));

/** The subject a class behaves as when none is set: what the app has always assumed. */
export const DEFAULT_MYP_SUBJECT = "myp-mathematics";

export function getSubject(key: string | null | undefined): SubjectProfile | undefined {
  return key ? BY_KEY.get(key) : undefined;
}

/** The subjects offered for a programme, in the order of the list above. */
export function subjectsFor(programme: Programme): SubjectProfile[] {
  return SUBJECTS.filter((s) => s.programme === programme);
}

/** A subject key if it is a real one for that programme; otherwise null (not set). */
export function parseSubject(value: unknown, programme: Programme): string | null {
  const subject = typeof value === "string" ? BY_KEY.get(value) : undefined;
  return subject && subject.programme === programme ? subject.key : null;
}

/** The titles of criteria A to D for a class's subject; mathematics when none is set or it has none. */
export function criterionNames(subjectKey: string | null | undefined): Record<CriterionLetter, string> {
  return getSubject(subjectKey)?.criteria ?? BY_KEY.get(DEFAULT_MYP_SUBJECT)!.criteria!;
}
