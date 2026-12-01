import "server-only";

import { listAssessments, listGradings, listQuestions, listSubmissions } from "@/lib/db/queries";
import { addMistakeCategory, listMistakeCategories } from "@/lib/db/mistake-categories";
import { getForbiddenNames, scrubOutput } from "@/lib/pipeline/guards";
import { runClaudeJson } from "@/lib/pipeline/run";

/** Enough evidence to see what recurs, few enough to fit one prompt. */
const PER_ASSESSMENT = 40;
const MAX_PASSAGES = 300;
/** Below this there is nothing to find a pattern in. */
export const MIN_PASSAGES = 15;

/** One passage per question (or Diploma mark) that lost something, spread across each assessment. */
export function collectLostMarkEvidence(): string[] {
  const out: string[] = [];
  for (const assessment of listAssessments()) {
    const questionById = new Map(listQuestions(assessment.id).map((q) => [q.id, q]));
    const forThis: string[] = [];
    for (const submission of listSubmissions(assessment.id)) {
      for (const grading of listGradings(submission.id)) {
        const question = questionById.get(grading.question_id);
        if (!question) continue;
        const c = grading.content as unknown as {
          finalPoints?: number | null;
          proposedPoints?: number;
          conservativePoints?: number;
          evidence?: string;
          subparts?: { awards?: { awarded?: boolean; finalAwarded?: boolean; evidence?: string }[] }[];
        };
        if (Array.isArray(c.subparts)) {
          for (const part of c.subparts) {
            for (const award of part.awards ?? []) {
              if ((award.finalAwarded ?? award.awarded) !== false) continue;
              const evidence = (award.evidence ?? "").trim();
              if (evidence.length >= 50) forThis.push(evidence);
            }
          }
          continue;
        }
        const awarded = c.finalPoints ?? c.proposedPoints ?? c.conservativePoints ?? 0;
        if (awarded >= question.max_points) continue;
        const evidence = (c.evidence ?? "").trim();
        if (evidence.length >= 50) forThis.push(evidence);
      }
    }
    const step = Math.max(1, Math.floor(forThis.length / PER_ASSESSMENT));
    for (let i = 0; i < forThis.length && out.length < MAX_PASSAGES; i += step) out.push(forThis[i]);
  }
  return out;
}

export function buildSuggestPrompt(passages: string[], existing: { name: string; definition: string }[]): string {
  const block = passages.map((p, i) => `[${i + 1}] ${p.replace(/\s+/g, " ").slice(0, 600)}`).join("\n\n");
  const have = existing.length
    ? `\nThe teacher already uses these kinds of mistake. Do NOT propose them again, or anything that would
often apply to the same passage as one of them:\n${existing.map((e) => `- ${e.name}: ${e.definition}`).join("\n")}\n`
    : "";
  return `You are reading real marking evidence from one secondary school teacher's assessments. Each
passage explains why a question lost marks.

Your job is to propose the recurring KINDS OF MISTAKE in this body of marking: how the student went
wrong, not the topic it happened in. A topic ("solving linear equations", "cell respiration") is
tracked elsewhere; "gave an answer without the reason the question asked for" is a kind of mistake.
${have}
Rules:
- Do NOT propose "the question was blank / not attempted" or "the work was illegible or crossed
  out". Both are counted separately.
- Propose between 4 and 12. Each must appear in several different passages; one that fits a single
  passage is not a pattern. If the evidence supports fewer, propose fewer.
- Name them the way this teacher would say them out loud to a student, not in education jargon.
- They must be distinguishable: if two would often both apply to the same passage, merge them.
- "about" is "question" when the subject work may be fine but the answer does not do what the
  question or command term asked (justify, explain, evaluate, show that); otherwise "work".

EVIDENCE:
${block}

Return ONLY strict JSON:
{ "kinds": [ { "name": "<short name>", "about": "<work|question>",
               "definition": "<one sentence: what counts as this>",
               "notThis": "<one sentence: the nearest thing that is NOT this>" } ] }
No prose, no code fences.`;
}

/**
 * Has the AI read the marking on file and suggest kinds of mistake. They are
 * saved as suggestions: nothing is sorted into one until the teacher approves it.
 */
export async function suggestMistakeCategories(): Promise<{ added: number; error: string | null }> {
  const passages = collectLostMarkEvidence();
  if (passages.length < MIN_PASSAGES) {
    return {
      added: 0,
      error: `There is not enough marking on file yet to see what recurs (${passages.length} marked-down questions; at least ${MIN_PASSAGES} are needed). Mark a class set first, or write your own below.`,
    };
  }
  const forbiddenNames = getForbiddenNames();
  const existing = [...listMistakeCategories("active"), ...listMistakeCategories("suggested")];
  const parsed = await runClaudeJson<{ kinds?: unknown }>({
    purpose: "mistake-categories-suggest",
    forbiddenNames,
    prompt: buildSuggestPrompt(passages, existing),
  });
  const clean = (v: unknown, max: number) => scrubOutput(String(v ?? ""), forbiddenNames).text.trim().slice(0, max);
  const taken = new Set(existing.map((e) => e.name.toLowerCase()));
  let added = 0;
  for (const raw of Array.isArray(parsed.kinds) ? parsed.kinds : []) {
    const k = raw as { name?: unknown; about?: unknown; definition?: unknown; notThis?: unknown };
    const name = clean(k.name, 120);
    if (!name || taken.has(name.toLowerCase())) continue;
    taken.add(name.toLowerCase());
    addMistakeCategory(
      {
        name,
        about: k.about === "question" ? "question" : "maths",
        definition: clean(k.definition, 500),
        notThis: clean(k.notThis, 500),
      },
      "suggested"
    );
    added += 1;
  }
  return { added, error: added === 0 ? "The AI found no recurring kinds of mistake it had not already suggested." : null };
}
