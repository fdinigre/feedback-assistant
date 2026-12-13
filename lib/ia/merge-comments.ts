// The comments on the student's copy of an IA draft, made fit for the student.
// Each criterion is judged on its own and for the teacher, so (a) one problem in
// the draft (axes described the wrong way round) comes back once per criterion it
// touches, each time in slightly different words, and (b) the wording is an
// examiner's. Here the AI rewrites every comment in words a student can act on and
// folds the repeats into one (when the student feedback is written, or on its own
// for feedback that already exists). The result is stored as groups; the PDFs print
// each group's one comment, naming every criterion it speaks for.
//
// Pure (no DB, no AI call, no mupdf): the prompt, the reading of the answer, and
// the applying of stored groups to the comments of the moment.

import type { IaStudentMerge } from "@/lib/types";

/** What this file needs of a comment on the paper (lib/ia/annotate-pdf.ts has the full shape). */
export type MergeableMark = {
  id: string;
  category: string;
  /** Every criterion a merged comment speaks for; absent on a comment that was not merged. */
  categories?: string[];
  quote: string;
  location: string;
  heading: string;
  comment: string;
  box?: { page: number; box: [number, number, number, number] };
};

/** Changes when the comment, its quote or its criterion changes, so a stale group is not applied. */
export function markHash(m: Pick<MergeableMark, "category" | "quote" | "comment">): string {
  const text = `${m.category}|${m.quote}|${m.comment}`;
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

const LEVEL_TALK = /\b(level|band|mark)s?\s*\d|\b\d\s*\/\s*(3|4|6|20)\b/i;

export function buildMergePrompt(args: {
  pseudonym: string;
  subjectLabel: string;
  /** The comments as the student would get them, names already taken out. */
  marks: MergeableMark[];
  nameOf: (category: string) => string;
}): string {
  const { pseudonym, subjectLabel, marks, nameOf } = args;
  const list = marks
    .map((m, i) => {
      const where = m.box ? `a figure, graph or table on page ${m.box.page}` : `${m.location || "the draft"} — on the words "${m.quote}"`;
      return `[${i + 1}] (${nameOf(m.category)}${m.id.startsWith("own-") ? ", TEACHER" : ""}) ${where}\n    ${m.comment}`;
    })
    .join("\n");
  return `You are rewriting the margin comments on the DRAFT of an IB Diploma ${subjectLabel} Internal Assessment so that
the student (${pseudonym}), who is 16 to 18 years old, can read them and act on them. Each comment below is tied to a
passage of the draft and belongs to one criterion. They were written criterion by criterion, for the teacher, so the
wording is often an examiner's, and several comments can make the SAME point about the SAME passage.

Return every comment rewritten for the student, with comments that repeat one point folded into one.

GROUPING
1. Put comments in one group only when they are about the same place in the draft AND tell the student the same
   thing. The same place means the same or overlapping quoted words (one quote may begin a few words before
   another, or cover one more sentence), or the same figure or table on the same page. Same place but different
   problems: keep them apart. The same problem at different places: keep them apart.
2. Every comment number appears exactly once in your answer: in a group with others, or alone.

WORDING (every comment, alone or merged)
3. Say what the problem is in words a student uses, in short sentences, with "you" and "your". No examiner's
   wording: not "the author", "the reader", "the exploration", "the candidate", and no phrases like "captioning
   rather than reflection" or "a statement of intent, not questioning" — say plainly what is missing or wrong.
   Keep the mathematical terms the student needs (mean, correlation, standard deviation, regression line).
4. Say only the issue. Do not quote or paraphrase a rubric or checklist statement, do not say "partly" or how far
   something is met, and never mention a level, band, mark, criterion or checklist.
5. One or two sentences, at most 35 words (45 for a merged comment that has to keep two details). Keep the
   detail that makes it about THIS draft: the numbers, the names of the quantities, what the passage claims.
6. Add nothing that is not in the comments. Never give a corrected value, the right working or the fix for a
   mathematics problem: do not tell the student more than the comments already do. A comment that only points
   at a problem ("Check ...") must still only point.
7. A comment marked TEACHER is the teacher's own words. Alone, return it exactly as it is. In a group, her
   wording is the merged comment, with a detail from the others added only if hers lacks it.
8. Every comment is the teacher speaking to the student in her own voice. Where a speaker is needed, use "I" / "my"
   as the teacher. Never write "your teacher", "your teacher's comment", "the teacher noted" or anything that
   refers to the teacher in the third person.

COMMENTS
${list}

Return ONLY strict JSON: an array of objects, each exactly { "members": [<comment numbers>], "comment": "<the comment for the student>" }.
No prose, no code fences.`;
}

/** The AI's answer, kept only where it is well formed; each comment in at most one group. The teacher's own note, alone, is never reworded. */
export function readMerges(raw: unknown, marks: MergeableMark[], scrub: (t: string) => string): IaStudentMerge[] {
  if (!Array.isArray(raw)) throw new Error("merge: expected a JSON array of groups.");
  const used = new Set<number>();
  const out: IaStudentMerge[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as { members?: unknown; comment?: unknown };
    const comment = scrub(String(r.comment ?? "").trim());
    if (!comment || LEVEL_TALK.test(comment) || !Array.isArray(r.members)) continue;
    const idx = [...new Set(r.members.map((n) => Math.round(Number(n)) - 1))].filter(
      (i) => Number.isInteger(i) && i >= 0 && i < marks.length && !used.has(i)
    );
    if (idx.length === 0 || (idx.length === 1 && marks[idx[0]].id.startsWith("own-"))) continue;
    idx.forEach((i) => used.add(i));
    out.push({ members: idx.map((i) => ({ id: marks[i].id, hash: markHash(marks[i]) })), comment });
  }
  return out;
}

/**
 * The stored groups that still hold: a member whose comment has been edited or
 * removed since leaves its group (and is printed as it now stands), and a group
 * left with no member is dropped.
 * `current` are the comments as they are stored now.
 */
export function validMerges(merges: IaStudentMerge[] | undefined, current: MergeableMark[]): IaStudentMerge[] {
  const hashById = new Map(current.map((m) => [m.id, markHash(m)]));
  return (merges ?? [])
    .map((g) => ({ ...g, members: g.members.filter((m) => hashById.get(m.id) === m.hash) }))
    .filter((g) => g.members.length >= 1);
}

const baseName = (heading: string) => heading.replace(/\s*·\s*partly\s*$/, "");

/** The comments in the student's wording, each group folded into one that stands where its first member stood. */
export function applyMerges<M extends MergeableMark>(marks: M[], merges: IaStudentMerge[]): M[] {
  if (merges.length === 0) return marks;
  const groupOf = new Map<string, IaStudentMerge>();
  for (const g of merges) for (const m of g.members) groupOf.set(m.id, g);
  const done = new Set<IaStudentMerge>();
  const out: M[] = [];
  for (const mark of marks) {
    const g = groupOf.get(mark.id);
    if (!g) {
      out.push(mark);
      continue;
    }
    if (done.has(g)) continue;
    done.add(g);
    const ids = new Set(g.members.map((m) => m.id));
    const members = marks.filter((m) => ids.has(m.id));
    if (members.length < 2) {
      out.push({ ...mark, comment: g.comment });
      continue;
    }
    // The widest passage any member points at is the one the merged comment points at.
    const anchor = members.find((m) => m.box) ?? [...members].sort((a, b) => b.quote.length - a.quote.length)[0];
    const categories = [...new Set(members.map((m) => m.category))];
    out.push({
      ...anchor,
      id: `merge-${members.map((m) => m.id).join("+")}`,
      category: categories[0],
      categories,
      heading: [...new Set(members.map((m) => baseName(m.heading)))].join(" + "),
      comment: g.comment,
    });
  }
  return out;
}
