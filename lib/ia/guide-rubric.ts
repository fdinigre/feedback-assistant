// A subject guide's internal-assessment criteria written out as a rubric in the
// same layout as the teacher's annotated exploration rubric, so the IA screens
// and prompts read it the same way: "A: Name", "/max", then one line per mark
// band ("2: descriptor (marks 1–2)") with its strands as bullets. Pure.

import { bandParts, type GuideContent } from "@/lib/guides/extract";

/** The highest mark in a band as the guide prints it: "1–2" -> 2, "0" -> 0, "5 - 6" -> 6. */
export function bandTop(levels: string): number | null {
  const numbers = (levels.match(/\d+/g) ?? []).map(Number);
  return numbers.length > 0 ? Math.max(...numbers) : null;
}

export function renderGuideRubric(content: GuideContent, title: string, total: number): string {
  const lines: string[] = [`${title}                                /${total}`, ""];
  for (const c of content.criteria) {
    lines.push(`${c.key}: ${c.name}`, `/${c.max}`);
    for (const band of c.bands) {
      const top = bandTop(band.levels);
      if (top === null) continue;
      const { stem, parts } = bandParts(band);
      const range = band.levels.trim() !== String(top) ? ` (marks ${band.levels.trim()})` : "";
      if (parts.length <= 1 && !parts[0]?.strand) {
        lines.push(`${top}: ${band.descriptor.replace(/\s+/g, " ").trim()}${range}`);
        continue;
      }
      lines.push(`${top}: ${(stem || "The work shows:").replace(/\s+/g, " ").trim()}${range}`);
      for (const p of parts) lines.push(`\t•\t${p.text.replace(/\s+/g, " ").trim()}`);
    }
    lines.push("");
  }
  return lines.join("\n");
}
