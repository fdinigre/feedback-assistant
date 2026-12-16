/**
 * A student's level on one learning target, worked out from marked work: the
 * share of the marks they earned on the questions tagged with the target, with
 * recent papers counting more than old ones. The levels are the four of the AI
 * SL learning targets checklist; only the teacher sets them by hand (an
 * override), never the student.
 *
 * Pure: no database, so the checks can pin the rules down.
 */

export type TargetLevel = 0 | 1 | 2 | 3 | 4;

export const LEVELS: { value: TargetLevel; label: string; cell: string; short: string }[] = [
  { value: 0, label: "Not rated", cell: "0 ⬜ Not rated", short: "—" },
  { value: 1, label: "Not yet", cell: "1 🔴 Not yet", short: "🔴" },
  { value: 2, label: "Getting there", cell: "2 🟡 Getting there", short: "🟡" },
  { value: 3, label: "Confident", cell: "3 🟢 Confident", short: "🟢" },
  { value: 4, label: "Exam ready", cell: "4 ⭐ Exam ready", short: "⭐" },
];

export function levelLabel(level: TargetLevel): string {
  return LEVELS[level].label;
}

/** The text the checklist's rating dropdown holds for a level, e.g. "3 🟢 Confident". */
export function levelCell(level: TargetLevel): string {
  return LEVELS[level].cell;
}

/** Confident or Exam ready: what the checklist counts as "secure". */
export function isSecure(level: TargetLevel): boolean {
  return level >= 3;
}

/** One marked question that tested the target. */
export type TargetEvidence = {
  earned: number;
  max: number;
  /** The paper's date (YYYY-MM-DD), or null when it has none. */
  date: string | null;
  /**
   * How much the question says about this target: 1 for a question tagged with
   * the target itself, less for one tagged with a wider target that covers it.
   */
  weight?: number;
  assessment?: string;
};

export type LevelRules = {
  /** A paper this many days older than the newest one counts half. */
  halfLifeDays: number;
  /** Lowest weighted share (0-1) for each level above Not yet. */
  gettingThere: number;
  confident: number;
  examReady: number;
  /** Exam ready also needs at least this many questions on the target itself. */
  examReadyMinQuestions: number;
};

export const DEFAULT_RULES: LevelRules = {
  halfLifeDays: 90,
  gettingThere: 0.4,
  confident: 0.65,
  examReady: 0.85,
  examReadyMinQuestions: 2,
};

export type ComputedLevel = {
  level: TargetLevel;
  /** Weighted share of marks, 0-1; null when there is no evidence. */
  share: number | null;
  /** Questions behind it (own and covering). */
  questions: number;
  /** Of those, questions tagged with the target itself. */
  ownQuestions: number;
  /** Plain marks, unweighted, for showing beside the level. */
  earned: number;
  max: number;
  /** Date of the newest paper behind it. */
  lastDate: string | null;
  assessments: string[];
};

function days(date: string): number {
  const t = Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
  return Number.isFinite(t) ? t / 86_400_000 : NaN;
}

export function shareToLevel(share: number, ownQuestions: number, rules: LevelRules = DEFAULT_RULES): TargetLevel {
  if (share >= rules.examReady && ownQuestions >= rules.examReadyMinQuestions) return 4;
  if (share >= rules.confident) return 3;
  if (share >= rules.gettingThere) return 2;
  return 1;
}

/**
 * The level from a target's evidence. Each question counts by its weight and
 * by how recent its paper is, measured from the student's newest paper (`asOf`,
 * or the newest date in the evidence) so levels do not drift as the calendar
 * moves on. A question with no date counts as if it were from the newest paper.
 */
export function computeLevel(
  evidence: TargetEvidence[],
  opts: { asOf?: string | null; rules?: LevelRules } = {}
): ComputedLevel {
  const rules = opts.rules ?? DEFAULT_RULES;
  const usable = evidence.filter((e) => e.max > 0 && (e.weight ?? 1) > 0);
  const dated = usable.map((e) => e.date).filter((d): d is string => !!d && Number.isFinite(days(d)));
  const newest = dated.length ? dated.reduce((a, b) => (a > b ? a : b)) : null;
  const asOf = opts.asOf ?? newest;
  let num = 0;
  let den = 0;
  let earned = 0;
  let max = 0;
  let own = 0;
  for (const e of usable) {
    const age = asOf && e.date && Number.isFinite(days(e.date)) ? Math.max(0, days(asOf) - days(e.date)) : 0;
    const w = (e.weight ?? 1) * Math.pow(0.5, age / rules.halfLifeDays);
    const clamped = Math.min(Math.max(e.earned, 0), e.max);
    num += w * clamped;
    den += w * e.max;
    earned += clamped;
    max += e.max;
    if ((e.weight ?? 1) >= 1) own += 1;
  }
  if (usable.length === 0 || den <= 0) {
    return { level: 0, share: null, questions: 0, ownQuestions: 0, earned: 0, max: 0, lastDate: null, assessments: [] };
  }
  const share = num / den;
  return {
    level: shareToLevel(share, own, rules),
    share,
    questions: usable.length,
    ownQuestions: own,
    earned,
    max,
    lastDate: newest,
    assessments: [...new Set(usable.map((e) => e.assessment).filter((a): a is string => !!a))],
  };
}

/** The level that counts: the teacher's own when she has set one, otherwise the computed one. */
export function effectiveLevel(computed: TargetLevel, override: TargetLevel | null | undefined): TargetLevel {
  return override ? override : computed;
}
