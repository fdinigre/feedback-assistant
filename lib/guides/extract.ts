// Reading a subject guide: which pages to send, what to ask, and what counts as
// a usable answer. Pure — no files, no database, no AI — so it can be checked.

/** One strand's descriptor inside a level band: "i" and what the student is able to do. */
export type GuideBandPart = { strand: string; text: string };
export type GuideBand = {
  levels: string;
  /** The whole band as read from the guide. */
  descriptor: string;
  /** The same band strand by strand, once split. Absent on a guide read before strands were split. */
  parts?: GuideBandPart[];
};

const STRAND_START = /(?:^|[\s|:;])((?:i{1,3}|iv|v|vi{1,3}|ix|x))\.\s+/gi;

/**
 * A level band strand by strand. A guide prints "The student is able to: i. …
 * ii. … iii. …" — one sentence per strand — and a level is judged strand by
 * strand, so each needs to stand on its own. `stem` is what comes before the
 * first strand. A band with no numbered strands but a list of points (a DP mark
 * band's bullets, read as "… | …") comes back as one unnamed part per point, each
 * its own checklist item; a single sentence (level 0) as one part.
 */
export function splitBand(descriptor: string): { stem: string; parts: GuideBandPart[] } {
  const marks: { strand: string; at: number; from: number }[] = [];
  for (const m of descriptor.matchAll(STRAND_START)) {
    const numeral = m[1].toLowerCase();
    const at = (m.index ?? 0) + m[0].indexOf(m[1]);
    marks.push({ strand: numeral, at, from: (m.index ?? 0) + m[0].length });
  }
  // Numerals must run i, ii, iii… in order to count as strands (an "i." inside a sentence does not).
  const ORDER = ["i", "ii", "iii", "iv", "v", "vi", "vii", "viii", "ix", "x"];
  const run = marks.filter((m, i) => m.strand === ORDER[i]);
  if (run.length < 2 || run.length !== marks.length) {
    const points = descriptor
      .split(/\s*\|\s*/)
      .map((t) => t.trim())
      .filter(Boolean);
    if (points.length > 1) return { stem: "", parts: points.map((text) => ({ strand: "", text })) };
    return { stem: "", parts: [{ strand: "", text: descriptor.trim() }] };
  }
  const clean = (t: string) => t.replace(/[\s|]+$/g, "").replace(/^[\s|]+/g, "").trim();
  return {
    stem: clean(descriptor.slice(0, run[0].at)),
    parts: run.map((m, i) => ({
      strand: m.strand,
      text: clean(descriptor.slice(m.from, i + 1 < run.length ? run[i + 1].at : undefined)),
    })),
  };
}

/** A band's strands: as saved, or split from its descriptor when it was saved whole. */
export function bandParts(band: GuideBand): { stem: string; parts: GuideBandPart[] } {
  const split = splitBand(band.descriptor);
  if (!band.parts || band.parts.length === 0) return split;
  // A point saved with others still joined to it (read, or confirmed, before points
  // were split) is split now, and a point that then appears twice is kept once.
  const seen = new Set<string>();
  const parts: GuideBandPart[] = [];
  for (const p of band.parts) {
    const pieces = p.strand ? [p.text] : p.text.split(/\s*\|\s*/);
    for (const text of pieces.map((t) => t.trim()).filter(Boolean)) {
      const key = `${p.strand}|${text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      parts.push({ strand: p.strand, text });
    }
  }
  return { stem: split.stem, parts };
}

/** The whole band again from its strands, for anything that wants it as one text. */
export function joinBand(stem: string, parts: GuideBandPart[]): string {
  const body = parts.map((p) => (p.strand ? `${p.strand}. ${p.text}` : p.text)).join(" | ");
  return stem ? `${stem} ${body}` : body;
}
export type GuideCriterion = {
  key: string;
  name: string;
  max: number;
  /** MYP: the strands (i, ii, iii…) the criterion assesses. Empty when the guide gives none. */
  strands: string[];
  bands: GuideBand[];
};
export type GuideContent = {
  /** The guide's own title and edition, as printed. */
  title: string;
  edition: string;
  criteria: GuideCriterion[];
};

export type GuidePage = { page: number; text: string };

/** As much guide text as is sent in one request. Gemini takes the prompt as an argument, which has a ceiling. */
export const GUIDE_CHAR_BUDGET = 70_000;

const CRITERIA_SIGNS = [
  /\bcriterion\s+[A-E]\b/i,
  /\bachievement\s+level/i,
  /\blevel\s+descriptor/i,
  /\bassessment\s+criteria\b/i,
  /\binternal\s+assessment\s+criteria\b/i,
  /\bmarks?\b[^\n]{0,40}\bdescriptor\b/i,
];

/** How strongly a page looks like part of the assessment criteria. */
export function criteriaScore(text: string): number {
  return CRITERIA_SIGNS.reduce((n, sign) => n + (sign.test(text) ? 1 : 0), 0);
}

/**
 * The pages worth sending: those that look like the criteria, each with the page
 * after it (a descriptor table runs on), in page order, up to the budget. The
 * strongest pages are kept first when there are too many. A guide is a hundred
 * pages; the criteria are a dozen of them.
 */
export function pickCriteriaPages(pages: GuidePage[], budget = GUIDE_CHAR_BUDGET): GuidePage[] {
  const wanted = new Map<number, number>(); // page -> score
  pages.forEach((p, i) => {
    const score = criteriaScore(p.text);
    if (score < 2) return;
    wanted.set(p.page, Math.max(wanted.get(p.page) ?? 0, score));
    const next = pages[i + 1];
    if (next) wanted.set(next.page, Math.max(wanted.get(next.page) ?? 0, 1));
  });
  // A descriptor table runs on over several pages, and a page in the middle of it
  // may carry only one sign (a "Level descriptor" heading): keep a page that still
  // looks like criteria while the page before it is kept, and the page after it.
  pages.forEach((p, i) => {
    const prev = pages[i - 1];
    if (!prev || !wanted.has(prev.page) || criteriaScore(p.text) < 1) return;
    wanted.set(p.page, Math.max(wanted.get(p.page) ?? 0, 1));
    const next = pages[i + 1];
    if (next) wanted.set(next.page, Math.max(wanted.get(next.page) ?? 0, 1));
  });
  const byStrength = [...wanted.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  const keep = new Set<number>();
  let used = 0;
  for (const [page] of byStrength) {
    const text = pages.find((p) => p.page === page)!.text;
    if (used + text.length > budget) continue;
    keep.add(page);
    used += text.length;
  }
  return pages.filter((p) => keep.has(p.page));
}

export function buildGuidePrompt(input: {
  subjectLabel: string;
  programme: "MYP" | "DP";
  pages: GuidePage[];
}): string {
  const scope =
    input.programme === "MYP"
      ? "the four assessment criteria (A, B, C, D) of this MYP subject group as they apply to MYP YEAR 5. " +
        "Where the guide prints separate tables for years 1, 3 and 5, use only the year 5 tables."
      : "the INTERNAL ASSESSMENT criteria of this DP subject (not the external examination papers). " +
        "A DP guide may name its criteria without letters: give them the keys A, B, C… in the order the guide prints them, " +
        "and read every criterion's descriptor table, even where it continues onto the next page.";
  return `You are reading pages from an International Baccalaureate subject guide for ${input.subjectLabel} (${input.programme}).

Extract ${scope}

Copy the guide's own wording exactly. Do not summarise, improve, merge or invent anything. If a level band's descriptor is a list of points, join the points with " | ". If something asked for is not on these pages, leave it empty rather than guessing. Where a level band has no descriptor for a strand (some strands only begin at the higher bands), leave that strand out of that band: do not write a placeholder such as "not assessed at this level".

Return ONLY a JSON object of this shape, with no prose before or after it:
{
  "title": "the guide's title as printed, or \\"\\"",
  "edition": "the edition, 'for use from' or 'first assessment' date as printed, or \\"\\"",
  "criteria": [
    {
      "key": "A",
      "name": "the criterion's title",
      "max": 8,
      "strands": ["i. …", "ii. …"],
      "bands": [
        { "levels": "0", "descriptor": "…" },
        { "levels": "1-2", "descriptor": "…" }
      ]
    }
  ]
}

"max" is the highest level or mark of that criterion. "strands" are the numbered objectives of an MYP criterion (i, ii, iii…); use [] when the guide gives none. "levels" is the level or mark range of the band exactly as printed ("1-2", "3", "5-6").

THE PAGES
${input.pages.map((p) => `[page ${p.page}]\n${p.text.trim()}`).join("\n\n")}`;
}

const text = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");

/**
 * Tidies what came back into a GuideContent, dropping anything malformed, and
 * says in plain words what looks wrong — for the teacher to see before confirming.
 */
export function normaliseGuide(raw: unknown): { content: GuideContent; problems: string[] } {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const problems: string[] = [];
  const criteria: GuideCriterion[] = [];
  for (const c of Array.isArray(obj.criteria) ? obj.criteria : []) {
    const row = (c && typeof c === "object" ? c : {}) as Record<string, unknown>;
    const name = text(row.name);
    // A Diploma guide may name its criteria without letters: they take A, B, C… in order.
    const key = text(row.key).toUpperCase().slice(0, 2) || String.fromCharCode(65 + criteria.length);
    if (!name) continue;
    const bands: GuideBand[] = [];
    for (const b of Array.isArray(row.bands) ? row.bands : []) {
      const band = (b && typeof b === "object" ? b : {}) as Record<string, unknown>;
      const levels = text(band.levels);
      const descriptor = text(band.descriptor);
      if (levels && descriptor) bands.push({ levels, descriptor, parts: splitBand(descriptor).parts });
    }
    const max = Number(row.max);
    criteria.push({
      key,
      name,
      max: Number.isFinite(max) && max > 0 ? Math.round(max) : 0,
      strands: (Array.isArray(row.strands) ? row.strands : []).map(text).filter(Boolean),
      bands,
    });
  }
  if (criteria.length === 0) problems.push("No criteria were found on the pages that were read.");
  for (const c of criteria) {
    if (c.bands.length === 0) problems.push(`Criterion ${c.key} came back with no level descriptors.`);
    if (c.max === 0) problems.push(`Criterion ${c.key} came back with no maximum.`);
  }
  const keys = criteria.map((c) => c.key);
  if (new Set(keys).size !== keys.length) problems.push("A criterion letter appears twice.");
  return { content: { title: text(obj.title), edition: text(obj.edition), criteria }, problems };
}
