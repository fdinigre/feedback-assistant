/**
 * The school's rules for the semester report, as data: how a criterion's
 * semester level is suggested, how the four levels make the 1-7 grade, the
 * descriptors, the Self-Direction scale and the checks on a comment.
 *
 * No imports, so the page's components and the checks can use it as it is.
 */

export const COMMENT_MIN = 300;
export const COMMENT_MAX = 700;
/** What the AI is asked for, so a draft lands well inside the school's limits once the name is in. */
export const COMMENT_AIM = { min: 450, max: 650 };

export type LevelPoint = {
  level: number;
  title: string;
  /** Still the tool's reading, not reviewed by the teacher. */
  provisional: boolean;
};

export type LevelSuggestion = {
  /** Null when nothing this semester assessed it. */
  level: number | null;
  /** One or two sentences for the teacher on why. */
  reason: string;
};

/**
 * A best-fit level for the semester from the levels on each task, oldest first.
 *
 * Never an average. The level is the one the work keeps landing on, with later
 * tasks counting for more (task 1 counts once, task 2 twice, and so on): the
 * level L that is closest, weighted, to all the levels on record. On a tie the
 * level nearer the most recent task wins, so a student who has moved up is
 * judged by where they now are.
 */
export function bestFitLevel(points: LevelPoint[]): LevelSuggestion {
  if (points.length === 0) return { level: null, reason: "Nothing this semester assessed it." };
  const unreviewed = points.filter((p) => p.provisional).length;
  const unreviewedNote =
    unreviewed === 0 ? "" : ` ${unreviewed === 1 ? "One of these is" : `${unreviewed} of these are`} not reviewed yet.`;
  if (points.length === 1) {
    return {
      level: points[0].level,
      reason: `Only one task assessed it this semester, so check it against what you saw in class.${unreviewedNote}`,
    };
  }

  const levels = points.map((p) => p.level);
  const latest = levels[levels.length - 1];
  const lo = Math.min(...levels);
  const hi = Math.max(...levels);
  let best = latest;
  let bestCost = Infinity;
  for (let candidate = lo; candidate <= hi; candidate++) {
    const cost = levels.reduce((sum, level, i) => sum + (i + 1) * Math.abs(level - candidate), 0);
    const nearerLatest = Math.abs(candidate - latest) < Math.abs(best - latest);
    if (cost < bestCost || (cost === bestCost && nearerLatest)) {
      best = candidate;
      bestCost = cost;
    }
  }

  const trail = levels.join(" → ");
  const mean = levels.reduce((a, b) => a + b, 0) / levels.length;
  const meanNote =
    Math.round(mean) !== best ? ` An average would say ${mean.toFixed(1)}, which is not how the level is decided.` : "";
  const why =
    levels.every((l) => l === best)
      ? "Every task is at this level."
      : best === latest
        ? "Where the work settles, with the later tasks counting for more."
        : "Where most of the work sits, with the later tasks counting for more.";
  return { level: best, reason: `Oldest first: ${trail}. ${why}${meanNote}${unreviewedNote}` };
}

/** MYP: the sum of the four criteria (out of 32) to the 1-7 grade, on the IB's published boundaries. */
const MYP_BOUNDARIES: { min: number; grade: number }[] = [
  { min: 28, grade: 7 },
  { min: 24, grade: 6 },
  { min: 19, grade: 5 },
  { min: 15, grade: 4 },
  { min: 10, grade: 3 },
  { min: 6, grade: 2 },
  { min: 1, grade: 1 },
];

/** Null until all four criteria have a level. */
export function mypGrade(levels: (number | null | undefined)[]): { total: number; grade: number } | null {
  if (levels.length !== 4 || levels.some((l) => l == null)) return null;
  const total = (levels as number[]).reduce((a, b) => a + b, 0);
  const grade = MYP_BOUNDARIES.find((b) => total >= b.min)?.grade ?? 1;
  return { total, grade };
}

/** The school's general grade descriptors, 1-7. */
export const GRADE_DESCRIPTORS: Record<number, string> = {
  1: "Produces work of very limited quality. Conveys many significant misunderstandings or lacks understanding of most concepts and contexts. Very rarely demonstrates critical or creative thinking. Very inflexible, rarely using knowledge or skills.",
  2: "Produces work of limited quality. Expresses misunderstandings or significant gaps in understanding for many concepts and contexts. Infrequently demonstrates critical or creative thinking. Generally inflexible in the use of knowledge and skills, infrequently applying knowledge and skills.",
  3: "Produces work of an acceptable quality. Communicates basic understanding of many concepts and contexts, with occasionally significant misunderstandings or gaps. Begins to demonstrate some basic critical and creative thinking. Is often inflexible in the use of knowledge and skills, requiring support even in familiar classroom situations.",
  4: "Produces good-quality work. Communicates basic understanding of most concepts and contexts with few misunderstandings and minor gaps. Often demonstrates basic critical and creative thinking. Uses knowledge and skills with some flexibility in familiar classroom situations, but requires support in unfamiliar situations.",
  5: "Produces generally high-quality work. Communicates secure understanding of concepts and contexts. Demonstrates critical and creative thinking, sometimes with sophistication. Uses knowledge and skills in familiar classroom and real-world situations and, with support, some unfamiliar real-world situations.",
  6: "Produces high-quality, occasionally innovative work. Communicates extensive understanding of concepts and contexts. Demonstrates critical and creative thinking, frequently with sophistication. Uses knowledge and skills in familiar and unfamiliar classroom and real-world situations, often with independence.",
  7: "Produces high-quality, frequently innovative work. Communicates comprehensive, nuanced understanding of concepts and contexts. Consistently demonstrates sophisticated critical and creative thinking. Frequently transfers knowledge and skills with independence and expertise in a variety of complex classroom and real-world situations.",
};

/** The school's 1-4 Self-Direction scale, as on its "Best-Fit & Reporting" sheet. */
export const SELF_DIRECTION_SCALE = [
  { level: "Dependent", number: 1, meaning: "Relies on guidance; flag at-risk patterns." },
  { level: "Developing", number: 2, meaning: "Applies strategies with support and reminders." },
  { level: "Independent", number: 3, meaning: "Applies consistently; manages learning." },
  { level: "Self-Directed", number: 4, meaning: "Manages and adapts; supports peers." },
] as const;

export type SelfDirectionLevel = (typeof SELF_DIRECTION_SCALE)[number]["level"];

export function isSelfDirectionLevel(value: unknown): value is SelfDirectionLevel {
  return SELF_DIRECTION_SCALE.some((s) => s.level === value);
}

/** "{{NAME}}" and the given name are a few letters apart: the count that matters is with the name in. */
export function commentLength(text: string): number {
  return text.trim().length;
}

export type CommentCheck = { ok: boolean; label: string };

const COMPARISON =
  /\b(other students|classmates|the rest of the class|most of the class|the class average|than (most|many|others|other students|your peers)|compared (to|with) (others|your peers|the class))\b/i;

/**
 * The school's comment rules that can be checked by reading the text. The rest
 * (balance of ATL and subject, actionable, personal, accurate) are hers to judge.
 */
export function checkComment(text: string, givenName: string): CommentCheck[] {
  const t = text.trim();
  const length = commentLength(t);
  const name = givenName.trim();
  return [
    {
      ok: length >= COMMENT_MIN && length <= COMMENT_MAX,
      label:
        length < COMMENT_MIN
          ? `Too short: ${length} characters, the school asks for ${COMMENT_MIN} to ${COMMENT_MAX}`
          : length > COMMENT_MAX
            ? `Too long: ${length} characters, the school asks for ${COMMENT_MIN} to ${COMMENT_MAX}`
            : `${length} characters (${COMMENT_MIN} to ${COMMENT_MAX})`,
    },
    {
      ok: name.length > 0 && new RegExp(`(?<!\\p{L})${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?!\\p{L})`, "u").test(t),
      label: "Uses the student's given name",
    },
    {
      ok: name.length > 0 && t.toLowerCase().startsWith(`${name.toLowerCase()}, you`),
      label: `Opens by speaking to the student (“${name || "Name"}, you…”)`,
    },
    { ok: /\byou(r|rs|rself)?\b/i.test(t), label: "Speaks to the student as “you”" },
    { ok: !COMPARISON.test(t), label: "No comparison with other students" },
    { ok: !t.includes("!"), label: "Formal: no exclamation marks" },
    { ok: !/\bCrit\b/i.test(t), label: "Names in full (\u201cCriterion D\u201d, not \u201cCrit D\u201d)" },
    { ok: !/\{\{\s*(FIRST)?NAME\s*\}\}/.test(t), label: "No placeholder left in the text" },
  ];
}

/**
 * A task title as a comment should say it: the class code in front dropped and
 * "Crit" written out. "G9E Crit D air quality" -> "Criterion D air quality task";
 * "9E Unit 1 Test" -> "Unit 1 Test". Applied before the titles go to the AI.
 */
export function readableTitle(title: string): string {
  let t = title.trim().replace(/^G?\d{1,2}\s?[A-Z]{1,4}\s+(?=\S)/, "");
  t = t.replace(/\b(Crit\.?|Criteria)\s*([A-D])\b/gi, "Criterion $2");
  t = t.replace(/\bU(\d{1,2})\b/g, "Unit $1");
  if (/^(Unit \d+ )?Criterion [A-D]\b/.test(t) && !/\b(task|test|quiz|project|assessment|investigation|exam)\b/i.test(t)) t += " task";
  return t || title.trim();
}
