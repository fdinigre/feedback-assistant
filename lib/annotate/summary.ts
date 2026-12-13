// The summary at the end of an annotated Criterion B or D paper: a small table
// with one row per rubric strand (the band the work reached, one sentence
// saying why and, below the top band, one saying why it went no higher) and a
// short overall comment. The bands are never written here:
// they are read from the rubric ticks already on record. Only the "why" lines
// and the comment are drafted by the AI, in the same call that writes the margin
// comments, and they are the teacher's to edit. Pure (no DB, no AI call).

import type { DescriptorCheckRow, LevelBand, RubricDescriptorRow } from "@/lib/types";

/** The criteria whose papers end with the strand table. */
export const SUMMARY_CRITERIA = ["B", "D"];

const BANDS: LevelBand[] = ["1-2", "3-4", "5-6", "7-8"];
const ROMAN = ["i", "ii", "iii", "iv", "v", "vi"];

/** Names short enough for a narrow column, in words a student uses. */
const SHORT_NAMES: Record<string, string> = {
  "B|i": "Find patterns",
  "B|ii": "Describe general rules",
  "B|iii": "Verify and justify rules",
  "D|i": "Identify elements",
  "D|ii": "Select strategies",
  "D|iii": "Apply strategies",
  "D|iv": "Degree of accuracy",
  "D|v": "Does it make sense",
};

/** One strand of the rubric as this paper was judged on it. */
export type StrandRow = {
  criterion: string;
  strand: string;
  name: string;
  /** The highest band whose statement is ticked; null when none is. */
  band: LevelBand | null;
  /** The marker's reason for that tick. */
  reachedEvidence: string;
  /** The next band up that has a statement for this strand, if the top was not reached. */
  nextBand: LevelBand | null;
  nextText: string | null;
  /** The marker's reason it was not met. */
  nextEvidence: string;
};

export type SummaryWhy = { criterion: string; strand: string; why: string };
/** What is stored beside the margin comments. */
export type PaperSummary = { whys: SummaryWhy[]; comment: string };
/** What the screen and the PDF show: the stored words joined to the bands as they stand now. */
export type SummaryView = {
  rows: { criterion: string; strand: string; label: string; level: string; why: string }[];
  comment: string;
};

/**
 * The strand a statement belongs to. The official Criterion D rubric numbers
 * "does the solution make sense" as iv in the 3-4 band and as v from 5-6 up,
 * where iv becomes the degree of accuracy. A student follows the idea, not the
 * numeral, so the statement goes by what it says.
 */
function strandOf(d: RubricDescriptorRow): string {
  const printed = d.strand!.trim();
  if (d.criterion === "D") {
    if (/makes? sense/i.test(d.text)) return "v";
    if (/accura/i.test(d.text)) return "iv";
  }
  return printed;
}

const keyOf = (criterion: string, strand: string) => `${criterion}-${strand}`.toLowerCase();

/** "7–8", as the rubric prints it. */
export function bandLabel(band: LevelBand | null): string {
  return band ? band.replace("-", "–") : "Not yet";
}

/**
 * The strands of the B and D rubrics with the band each one reached. A criterion
 * nobody has judged on this paper gives no rows, and neither does a rubric whose
 * statements carry no strand labels: there is nothing to put in the first column.
 */
export function strandRows(descriptors: RubricDescriptorRow[], checks: DescriptorCheckRow[]): StrandRow[] {
  const checkOf = new Map(checks.map((c) => [c.descriptor_id, c]));
  const groups = new Map<string, RubricDescriptorRow[]>();
  for (const d of descriptors) {
    if (!SUMMARY_CRITERIA.includes(d.criterion) || !d.strand?.trim()) continue;
    const key = keyOf(d.criterion, strandOf(d));
    groups.set(key, [...(groups.get(key) ?? []), d]);
  }
  const judged = new Set(
    descriptors
      .filter((d) => {
        const c = checkOf.get(d.id);
        return c && (c.met_final ?? c.met_proposed) !== null;
      })
      .map((d) => d.criterion)
  );
  const rows: StrandRow[] = [];
  for (const group of groups.values()) {
    const first = group[0];
    if (!judged.has(first.criterion)) continue;
    const strand = strandOf(first);
    const byBand = new Map(group.map((d) => [d.band, d]));
    const met = (band: LevelBand) => {
      const d = byBand.get(band);
      const c = d ? checkOf.get(d.id) : undefined;
      return c ? (c.met_final ?? c.met_proposed) === 1 : false;
    };
    const band = [...BANDS].reverse().find(met) ?? null;
    const nextBand = BANDS.find((b) => byBand.has(b) && (band === null || BANDS.indexOf(b) > BANDS.indexOf(band))) ?? null;
    const reached = band ? byBand.get(band)! : null;
    const next = nextBand ? byBand.get(nextBand)! : null;
    rows.push({
      criterion: first.criterion,
      strand,
      name: SHORT_NAMES[`${first.criterion}|${strand.toLowerCase()}`] ?? clip(group[group.length - 1].text),
      band,
      reachedEvidence: reached ? (checkOf.get(reached.id)?.evidence ?? "").trim() : "",
      nextBand,
      nextText: next ? (next.student_text?.trim() || next.text.trim()) : null,
      nextEvidence: next ? (checkOf.get(next.id)?.evidence ?? "").trim() : "",
    });
  }
  const order = (s: string) => {
    const i = ROMAN.indexOf(s.toLowerCase());
    return i === -1 ? 99 : i;
  };
  return rows.sort((a, b) => a.criterion.localeCompare(b.criterion) || order(a.strand) - order(b.strand));
}

function clip(text: string): string {
  const t = text.trim().replace(/\.$/, "");
  const cut = t.length > 38 ? `${t.slice(0, 36).replace(/\s+\S*$/, "")}…` : t;
  return cut.charAt(0).toUpperCase() + cut.slice(1);
}

/** The part of the prompt that asks for the table's sentences and the overall comment. */
export function summaryPromptBlock(rows: StrandRow[]): string {
  const lines = rows
    .map((r) => {
      const reached = r.band
        ? `reached ${r.band}. The marker's reason: ${r.reachedEvidence || "(none written)"}`
        : "no band reached yet.";
      const next = r.nextBand
        ? ` Not met at ${r.nextBand} ("${r.nextText}"): ${r.nextEvidence || "(no reason written)"}`
        : "";
      return `- [${keyOf(r.criterion, r.strand)}] ${r.name}: ${reached}${next}`;
    })
    .join("\n");
  return `THE RUBRIC, STRAND BY STRAND (already judged — never change or question a band):
${lines}

A SUMMARY FOR THE LAST PAGE. Besides the margin comments, write the words for a small table the student reads
at the end of the paper, and one overall comment. The table already shows the band for each strand; you write
only the reason.
S1. "strands": one object for every strand listed above, same key, same order. "why" is ONE sentence, at most
    22 words, that says what in the work earned that band: name the question ("Q7") and use the student's own
    numbers or words. Where a higher band was not met (the line above says "Not met at"), ALWAYS add a second
    short sentence, at most 16 words, giving the reason it did not go higher: the one thing that was missing,
    taken from the marker's reason for "not met" ("It did not go higher because you did not say if the values
    are too high or too low."). Where the top was reached, write no such sentence. Where no band was reached,
    say plainly what was missing.
S2. "overall": the teacher's comment, 2 to 4 short sentences, at most 60 words in all. First the one thing
    done best, named exactly. Then the one or two things that matter most for next time, each written as
    something to DO ("Use the numbers when you compare the players."). Nothing the table already says word for
    word. No general advice ("keep practising", "show more working", "be more careful").
S3. Language: the reader is a school student and may be learning English. Short sentences. Everyday words.
    Write "you" and "your". No rubric wording ("authentic real-life situation", "degree of accuracy of the
    solution", "mathematical strategies"): say the plain thing instead ("how exact your answer is"). Never write
    "strand", "descriptor", "criterion", "band" or a level number. No greetings, no "well done", no "overall".
S4. Say only what the marker's reasons support. Rules 4, 5 and 6 above apply here too: in the "why" lines, say
    what the work did and what was missing, never an instruction to change this paper. Advice for next time
    belongs in "overall".`;
}

/** Marks and level numbers are not for the student's summary any more than for the margin. */
const MARK_TALK = /\b\d+(?:\.\d+)?\s*\/\s*\d+\s*(?:marks?|points?)\b|\b(?:level|band)\s*\d\b/i;

/**
 * The AI's summary made safe to store: one sentence for each strand of this
 * paper and no others, and the comment. Null when it wrote nothing usable.
 */
export function readSummary(
  raw: { strands?: unknown; overall?: unknown },
  rows: StrandRow[],
  scrub: (text: string) => string
): PaperSummary | null {
  const given = new Map<string, string>();
  if (Array.isArray(raw.strands)) {
    for (const item of raw.strands) {
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;
      const key = String(r.key ?? "").trim().replace(/^\[|\]$/g, "").toLowerCase();
      const why = scrub(String(r.why ?? "").trim());
      if (key && why && !MARK_TALK.test(why)) given.set(key, why);
    }
  }
  const whys = rows.map((r) => ({ criterion: r.criterion, strand: r.strand, why: given.get(keyOf(r.criterion, r.strand)) ?? "" }));
  let comment = scrub(String(raw.overall ?? "").trim());
  if (MARK_TALK.test(comment)) comment = "";
  if (!comment && whys.every((w) => !w.why)) return null;
  return { whys, comment };
}

/** What the teacher saved from the page, or what was stored: anything else is no summary. */
export function readSavedSummary(raw: unknown): PaperSummary | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const whys: SummaryWhy[] = [];
  if (Array.isArray(r.whys)) {
    for (const item of r.whys) {
      if (!item || typeof item !== "object") continue;
      const w = item as Record<string, unknown>;
      const criterion = String(w.criterion ?? "").trim();
      const strand = String(w.strand ?? "").trim();
      if (criterion && strand) whys.push({ criterion, strand, why: String(w.why ?? "").trim() });
    }
  }
  return { whys, comment: String(r.comment ?? "").trim() };
}

/**
 * The stored words beside the bands as they stand now, so a tick the teacher
 * changes after the summary was written shows in the table at once.
 */
export function summaryView(rows: StrandRow[], summary: PaperSummary | null): SummaryView | null {
  if (!summary || rows.length === 0) return null;
  const whyOf = new Map(summary.whys.map((w) => [keyOf(w.criterion, w.strand), w.why]));
  const several = new Set(rows.map((r) => r.criterion)).size > 1;
  return {
    rows: rows.map((r) => ({
      criterion: r.criterion,
      strand: r.strand,
      label: `${several ? `${r.criterion} ` : ""}${r.strand}. ${r.name}`,
      level: bandLabel(r.band),
      why: whyOf.get(keyOf(r.criterion, r.strand)) ?? "",
    })),
    comment: summary.comment,
  };
}
