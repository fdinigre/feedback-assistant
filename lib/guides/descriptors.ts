// From a confirmed guide to an assessment's rubric rows: one requirement per
// strand per level band, which is the shape the rubric editor already works in.
// Pure.

import { bandParts, type GuideContent } from "./extract";

export type GuideDescriptorRow = {
  band: "1-2" | "3-4" | "5-6" | "7-8";
  strand: string | null;
  position: number;
  text: string;
};

const BANDS = ["1-2", "3-4", "5-6", "7-8"] as const;
const NOT_A_REQUIREMENT = /^\(?\s*(not\s+(demonstrated|assessed|applicable|required|addressed)|n\/?a\b|none\b|—|-)\s*(at this level|at this band)?\s*\.?\)?\.?$/i;

/** "1–2", "1 - 2" and "1-2" are the same band; anything else (level 0, a DP mark range) is not an MYP band. */
function mypBand(levels: string): GuideDescriptorRow["band"] | null {
  const tidy = levels.replace(/[‐-―]/g, "-").replace(/\s+/g, "");
  return (BANDS as readonly string[]).includes(tidy) ? (tidy as GuideDescriptorRow["band"]) : null;
}

/** The guide's descriptors for one criterion, strand by strand, lowest band first. Empty if the guide has none. */
export function guideDescriptorsFor(content: GuideContent, criterion: string): GuideDescriptorRow[] {
  const found = content.criteria.find((c) => c.key === criterion);
  if (!found) return [];
  const rows: GuideDescriptorRow[] = [];
  for (const band of BANDS) {
    const source = found.bands.find((b) => mypBand(b.levels) === band);
    if (!source) continue;
    bandParts(source).parts.forEach((part, position) => {
      const text = part.text.trim();
      // A strand that only begins at a higher band is sometimes filled in as "(not
      // demonstrated at this level)". That is not a requirement a student can meet.
      if (!text || NOT_A_REQUIREMENT.test(text)) return;
      rows.push({ band, strand: part.strand || null, position: rows.filter((r) => r.band === band).length, text });
    });
  }
  return rows;
}
