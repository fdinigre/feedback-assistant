import "server-only";

import {
  TARGET_OTHER,
  TARGET_TOPIC,
  allTargets,
  applyMatch,
  countUnmatchedMistakes,
  findOrCreateSuggestion,
  getSuggestion,
  getTarget,
  listSuggestions,
  listUnmatchedMistakes,
} from "@/lib/db/skill-targets";
import { PRIOR_KNOWLEDGE_SKILL_IDS, coreSkillPromptBlock } from "@/lib/errors/core-skills";
import { targetPromptBlock } from "@/lib/errors/skill-targets";
import { getForbiddenNames, scrubOutput } from "@/lib/pipeline/guards";
import { runClaudeJson } from "@/lib/pipeline/run";

/**
 * Matches the marking notes already on file to the fixed targets, without
 * re-marking anything: each tag keeps its note and gains a target. New papers get
 * their target when "Sort the mistakes" runs (lib/errors/classify.ts); this is for
 * the tags made before targets existed, and for any left unmatched since.
 *
 * Done in batches so a long job can be stopped and picked up again, and so a
 * single failed call loses forty notes rather than all of them.
 */

export const MATCH_BATCH_SIZE = 40;

export type MatchProgress = {
  /** Notes (distinct skill + wording) matched in this batch. */
  matched: number;
  /** Mistake rows still waiting for a target. */
  remaining: number;
};

export async function matchMistakesBatch(): Promise<MatchProgress> {
  const batch = listUnmatchedMistakes().slice(0, MATCH_BATCH_SIZE);
  if (batch.length === 0) return { matched: 0, remaining: countUnmatchedMistakes() };

  const targets = allTargets();
  const open = listSuggestions("open");
  const suggestionBlock = open.length
    ? `\nSlips already suggested and waiting for the teacher (answer "suggestion:<number>" when it is the same slip):\n${open
        .map((s) => `  suggestion:${s.id}  [${s.skill}]  ${s.statement}`)
        .join("\n")}\n`
    : "";

  const items = batch
    .map((m, i) => `m${i + 1}  [tagged ${m.skill}]  ${m.quote.replace(/\s+/g, " ").slice(0, 300)}`)
    .join("\n");

  const prompt = `Each line below is a short note from a teacher's marking of a student's mathematics, saying what went
wrong on one question, with the skill it was first filed under. Match each note to ONE fixed learning target
from the list, or say it fits none.

CORE SKILLS (the group each target sits under):
${coreSkillPromptBlock()}

FIXED TARGETS, by skill:
${targetPromptBlock(targets)}
${suggestionBlock}
For each note answer "target" with exactly one of:
- a target id from the list. Match on the slip the note describes, not on the topic it happened in. Use the
  closest skill the note was filed under only as a hint: a note filed under another skill (such as moving
  between representations) still belongs to a target if the slip it describes is one (reading the slope as the
  intercept is applied-context.interpret-gradient-intercept).
- "other", with a "proposal", when the note describes a genuine slip in earlier-years maths (arithmetic,
  algebra, using formulas, reading an applied problem) that no target describes. The proposal is ONE sentence
  starting "I can", in correct mathematical language a 14-year-old can read, naming what to do right. Never
  stretch a target to cover a slip it does not describe.
- "topic" when the note is about knowing the unit's own topic (probability rules, sequences, quartiles, how to
  plot or label a graph, interval notation, rounding, GDC menus, which formula a question needs) rather than an
  earlier-years skill.

NOTES:
${items}

Return ONLY strict JSON, one entry per note:
{ "matches": [ { "n": "m1", "target": "<target id | suggestion:<number> | other | topic>", "proposal": "<I can ... only when other>" } ] }
No prose, no code fences.`;

  const parsed = await runClaudeJson<{
    matches?: { n?: string; target?: string; proposal?: string }[];
  }>({
    purpose: "match-targets",
    prompt,
    forbiddenNames: getForbiddenNames(),
    model: "haiku",
  });

  const byLabel = new Map((parsed.matches ?? []).map((m) => [String(m.n ?? "").trim(), m]));
  let matched = 0;
  batch.forEach((note, i) => {
    const answer = byLabel.get(`m${i + 1}`);
    if (!answer) return; // left unmatched, tried again next batch
    const picked = typeof answer.target === "string" ? answer.target.trim() : "";

    const target = picked ? getTarget(picked) : undefined;
    if (target) {
      applyMatch(note, { target: target.id, skill: target.skill });
      matched += 1;
      return;
    }
    const waiting = picked.startsWith("suggestion:") ? getSuggestion(Number(picked.slice(11))) : undefined;
    if (waiting && waiting.status === "open") {
      applyMatch(note, { target: TARGET_OTHER, skill: waiting.skill, suggestionId: waiting.id });
      matched += 1;
      return;
    }
    const proposal = scrubOutput(String(answer.proposal ?? ""), getForbiddenNames()).text.trim();
    if (
      picked === TARGET_OTHER &&
      /^I can /.test(proposal) &&
      PRIOR_KNOWLEDGE_SKILL_IDS.has(note.skill)
    ) {
      const suggestion = findOrCreateSuggestion(note.skill, proposal.slice(0, 240));
      applyMatch(note, { target: TARGET_OTHER, suggestionId: suggestion.id });
      matched += 1;
      return;
    }
    if (picked === TARGET_TOPIC || picked === TARGET_OTHER) {
      applyMatch(note, { target: TARGET_TOPIC });
      matched += 1;
    }
    // Anything else (an id that does not exist) stays unmatched rather than being guessed at.
  });

  return { matched, remaining: countUnmatchedMistakes() };
}
