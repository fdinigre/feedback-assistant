// Setup as a short numbered list: which parts this assessment needs, in the order
// to do them, and which are still to do. Pure: it reads the same "missing" lines
// the completeness check produces, so the two can never disagree.

export type SetupPartKey =
  | "criteria"
  | "questions"
  | "key"
  | "thresholds"
  | "rubric"
  | "mask"
  // A Diploma paper's own parts.
  | "files"
  | "parse"
  | "boundaries";
export type SetupPart = {
  key: SetupPartKey;
  title: string;
  /** The page anchor of the section where this part is done. */
  anchor: string;
  done: boolean;
  /** What is still missing for this part, in the completeness check's own words. */
  missing: string[];
};

const MATCH: Record<SetupPartKey, RegExp> = {
  criteria: /criteria this project/i,
  questions: /question/i,
  key: /worked solution|exemplar|markscheme|exam paper/i,
  thresholds: /threshold|boundary/i,
  rubric: /rubric|descriptor/i,
  mask: /name mask/i,
  files: /^Upload the (exam paper|official markscheme)/i,
  parse: /markscheme parse/i,
  boundaries: /grade boundary/i,
};

const TITLE: Record<SetupPartKey, string> = {
  criteria: "What is being assessed",
  questions: "Questions and points",
  key: "Answers to mark against",
  thresholds: "Points needed for each level",
  rubric: "Rubric for each criterion",
  mask: "Hide student names",
  files: "Paper and markscheme",
  parse: "Check how the markscheme was read",
  boundaries: "Grade boundaries",
};

/** `parts` is the list that applies to this assessment, in the order to do them. */
export function buildSetupChecklist(parts: SetupPartKey[], missing: string[]): SetupPart[] {
  // Each missing line belongs to the first part it matches, so none is shown twice.
  const taken = new Set<string>();
  const byPart = new Map<SetupPartKey, string[]>();
  // The Diploma parts first: their lines also mention a markscheme or a boundary.
  const order: SetupPartKey[] = ["mask", "files", "parse", "boundaries", "rubric", "thresholds", "key", "criteria", "questions"];
  for (const key of order) {
    const mine = missing.filter((m) => !taken.has(m) && MATCH[key].test(m));
    mine.forEach((m) => taken.add(m));
    byPart.set(key, mine);
  }
  const questionsMissing = (byPart.get("questions") ?? []).length > 0;
  return parts.map((key) => {
    const lines = byPart.get(key) ?? [];
    // Thresholds are only asked for once there are questions to set them for, so
    // with no questions yet they are not missing — but they are not done either.
    const waiting = key === "thresholds" && questionsMissing && parts.includes("questions");
    return { key, title: TITLE[key], anchor: `setup-${key}`, done: lines.length === 0 && !waiting, missing: lines };
  });
}
