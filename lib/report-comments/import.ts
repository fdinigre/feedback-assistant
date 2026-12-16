/**
 * Comments she wrote outside the app, pasted in: each one matched to its
 * student by name, on her computer. Pure, so the matching can be checked.
 *
 * Accepts what a document or spreadsheet copy gives: one comment per paragraph
 * (or per line), each either starting with or containing the student's name;
 * a "Name:" or "Name<tab>" label in front is taken off; a name on a line of its
 * own goes with the comment after it.
 */

export type ImportStudent = { id: number; name: string };
export type ImportResult = {
  matches: { studentId: number; comment: string }[];
  /** Paragraphs no student could be found in, or where two fit equally. */
  unmatched: string[];
  /** Students given more than one comment: the last one is kept. */
  repeated: number[];
};

function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function wordAt(text: string, word: string, flags = ""): number {
  const m = new RegExp(`(?<!\\p{L})${escape(word)}(?!\\p{L})`, `u${flags}`).exec(text);
  return m ? m.index : -1;
}

/** The one student a paragraph is about: a full name wins, then a first name only one student has. */
export function whoIsIt(text: string, students: ImportStudent[]): ImportStudent | null {
  const full = students
    .map((s) => ({ s, at: wordAt(text, s.name.trim(), "i") }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at);
  if (full.length) return full[0].s;
  const firstCount = new Map<string, number>();
  for (const s of students) {
    const first = s.name.trim().split(/\s+/)[0].toLowerCase();
    firstCount.set(first, (firstCount.get(first) ?? 0) + 1);
  }
  const byFirst = students
    .map((s) => ({ s, first: s.name.trim().split(/\s+/)[0] }))
    .filter((x) => x.first.length >= 2 && firstCount.get(x.first.toLowerCase()) === 1)
    .map((x) => ({ s: x.s, at: wordAt(text, x.first) }))
    .filter((x) => x.at >= 0)
    .sort((a, b) => a.at - b.at);
  if (byFirst.length === 0) return null;
  if (byFirst.length > 1 && byFirst[0].at === byFirst[1].at) return null;
  return byFirst[0].s;
}

/** Takes a "Full Name:" / "Full Name<tab>" / "Full Name -" label off the front. */
function withoutLabel(text: string, student: ImportStudent): string {
  for (const name of [student.name.trim(), student.name.trim().split(/\s+/)[0]]) {
    const label = new RegExp(`^\\s*${escape(name)}\\s*(:|\\t|\\s-\\s|\\s–\\s)\\s*`, "i");
    if (label.test(text)) return text.replace(label, "").trim();
  }
  return text.trim();
}

export function matchComments(pasted: string, students: ImportStudent[]): ImportResult {
  const text = pasted.replace(/\r\n?/g, "\n").trim();
  const blocks = (/\n\s*\n/.test(text) ? text.split(/\n\s*\n/) : text.split("\n"))
    .map((b) => b.replace(/\s*\n\s*/g, " ").trim())
    .filter(Boolean);

  const out = new Map<number, string>();
  const repeated = new Set<number>();
  const unmatched: string[] = [];
  let pending: ImportStudent | null = null;

  for (const block of blocks) {
    // A name on its own: the comment is the next paragraph.
    const alone = students.find((s) => block.replace(/[:\t]+$/, "").trim().toLowerCase() === s.name.trim().toLowerCase());
    if (alone) {
      pending = alone;
      continue;
    }
    const student = pending ?? whoIsIt(block, students);
    pending = null;
    if (!student) {
      unmatched.push(block);
      continue;
    }
    if (out.has(student.id)) repeated.add(student.id);
    out.set(student.id, withoutLabel(block, student));
  }
  return {
    matches: [...out.entries()].map(([studentId, comment]) => ({ studentId, comment })),
    unmatched,
    repeated: [...repeated],
  };
}
