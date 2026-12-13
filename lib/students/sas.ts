// Pure: used by the student pages on both sides of the server boundary.

/** CAT4 standard age scores: mean 100, and GL's bands either side of it. */
export const SAS_RANGE: [number, number] = [59, 141];
export const SAS_AVERAGE: [number, number] = [89, 111];
export function sasBand(value: number): "Very low" | "Below average" | "Average" | "Above average" | "Very high" {
  if (value >= 127) return "Very high";
  if (value >= 112) return "Above average";
  if (value >= 89) return "Average";
  if (value >= 74) return "Below average";
  return "Very low";
}

