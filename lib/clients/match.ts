// Pure helpers for the client feature; no "server-only", so the checks and the
// class page can use them.
import type { Persona, StudentClientRow } from "@/lib/types";

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/**
 * The option a free-text answer means, if it means one: an exact match, then
 * one containing the other ("Jeddah" in "Jeddah, Saudi Arabia"; "(a) Sends
 * 1,500 SAR/month…" for "sends 1,500 SAR a month to mom"), then most shared
 * words. Null when nothing is close — the text is kept as written instead.
 */
export function closestOption(value: string | null | undefined, options: string[]): string | null {
  if (!value || !value.trim()) return null;
  const v = norm(value);
  if (!v) return null;
  const exact = options.find((o) => norm(o) === v);
  if (exact) return exact;
  const contained = options.find((o) => {
    const n = norm(o).replace(/^[a-z] /, ""); // "(a) " prefix
    return n.length > 3 && (v.includes(n) || n.includes(v));
  });
  if (contained) return contained;
  const words = new Set(v.split(" ").filter((w) => w.length > 2));
  let best: { option: string; score: number } | null = null;
  for (const o of options) {
    const ow = norm(o).split(" ").filter((w) => w.length > 2);
    if (ow.length === 0) continue;
    const shared = ow.filter((w) => words.has(w)).length;
    const score = shared / ow.length;
    if (score >= 0.5 && (!best || score > best.score)) best = { option: o, score };
  }
  return best?.option ?? null;
}

/**
 * Puts back a first name the roster scrub took out of the stored library text
 * ("[name] Al-Ghamdi" when a student shares the persona's first name), from the
 * original file read on this machine. Unchanged when it cannot be found.
 */
export function restorePersonaName(name: string, originalText: string): string {
  if (!name.includes("[name]")) return name;
  const rest = name.replace("[name]", "").trim();
  if (!rest) return name;
  const escaped = rest.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m = new RegExp(`(\\p{Lu}[\\p{L}'’-]+)\\s+${escaped}`, "u").exec(originalText);
  return m ? `${m[1]} ${rest}` : name;
}

/** A client as one line, for prompts and for the page: "Faisal Al-Shehri — Bank analyst, Jeddah; complication: …". */
export function describeClient(client: Pick<StudentClientRow, "persona" | "career" | "city" | "complication" | "notes">, persona?: Persona): string {
  const parts: string[] = [];
  if (client.persona) parts.push(client.persona);
  const custom = [client.career, client.city].filter(Boolean).join(", ");
  if (custom) parts.push(custom);
  let line = parts.join(" — ");
  if (client.complication) line += `${line ? "; " : ""}complication: ${client.complication}`;
  if (client.notes) line += `${line ? "; " : ""}${client.notes}`;
  if (persona) {
    const fixed = [persona.age ? `age ${persona.age}` : null, persona.income ? `income ${persona.income}` : null, persona.facts]
      .filter(Boolean)
      .join("; ");
    if (fixed) line += `\nFrom the persona library: ${fixed}`;
  }
  return line;
}
