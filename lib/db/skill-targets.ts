import "server-only";

import { getDb } from "@/lib/db/index";
import {
  SKILL_TARGETS,
  SKILL_TARGET_BY_ID,
  type SkillTargetDef,
} from "@/lib/errors/skill-targets";

/** What a skill tag's `target` column can hold besides a target id. */
export const TARGET_OTHER = "other"; // a real prior-knowledge slip the list does not cover yet
export const TARGET_TOPIC = "topic"; // topic knowledge, not prior knowledge

export type CustomTargetRow = {
  id: string;
  skill: string;
  statement: string;
  created_at: string;
};

export type SuggestionRow = {
  id: number;
  skill: string;
  statement: string;
  status: "open" | "approved" | "merged" | "rejected";
  target_id: string | null;
  created_at: string;
};

/** The fixed list plus any targets the teacher has approved from suggestions. */
export function allTargets(): SkillTargetDef[] {
  const custom = (
    getDb().prepare("SELECT * FROM custom_skill_targets ORDER BY created_at, id").all() as CustomTargetRow[]
  ).map((c) => ({
    id: c.id,
    skill: c.skill,
    statement: c.statement,
    hint: c.statement,
  }));
  return [...SKILL_TARGETS, ...custom];
}

export function getTarget(id: string): SkillTargetDef | undefined {
  const fixed = SKILL_TARGET_BY_ID.get(id);
  if (fixed) return fixed;
  const row = getDb().prepare("SELECT * FROM custom_skill_targets WHERE id = ?").get(id) as
    | CustomTargetRow
    | undefined;
  return row
    ? { id: row.id, skill: row.skill, statement: row.statement, hint: row.statement }
    : undefined;
}

// ---------------------------------------------------------------------------
// Suggestions: slips that are real prior-knowledge gaps but fit no target
// ---------------------------------------------------------------------------

function normalise(statement: string): string {
  return statement.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export function listSuggestions(status: SuggestionRow["status"] = "open"): SuggestionRow[] {
  return getDb()
    .prepare("SELECT * FROM target_suggestions WHERE status = ? ORDER BY id")
    .all(status) as SuggestionRow[];
}

/** An open suggestion with the same wording is reused, so repeats pile up under one line. */
export function findOrCreateSuggestion(skill: string, statement: string): SuggestionRow {
  const db = getDb();
  const wanted = normalise(statement);
  const open = listSuggestions("open");
  const same = open.find((s) => s.skill === skill && normalise(s.statement) === wanted);
  if (same) return same;
  const result = db
    .prepare("INSERT INTO target_suggestions (skill, statement) VALUES (?, ?)")
    .run(skill, statement.trim());
  return db
    .prepare("SELECT * FROM target_suggestions WHERE id = ?")
    .get(result.lastInsertRowid) as SuggestionRow;
}

export function getSuggestion(id: number): SuggestionRow | undefined {
  return getDb().prepare("SELECT * FROM target_suggestions WHERE id = ?").get(id) as
    | SuggestionRow
    | undefined;
}

/** Marks the mistakes waiting on a suggestion, with the notes behind them. */
export function listSuggestionEvidence(
  suggestionId: number
): { id: number; submission_id: number; quote: string }[] {
  return getDb()
    .prepare("SELECT id, submission_id, quote FROM question_skill_tags WHERE suggestion_id = ?")
    .all(suggestionId) as { id: number; submission_id: number; quote: string }[];
}

/** Approving turns the suggestion into a custom target and moves its mistakes onto it. */
export function approveSuggestion(id: number, statement: string, skill?: string): string | null {
  const db = getDb();
  const suggestion = getSuggestion(id);
  if (!suggestion || suggestion.status !== "open") return null;
  const finalSkill = skill || suggestion.skill;
  const clean = statement.trim();
  if (!clean) return null;
  const n = (
    db
      .prepare("SELECT COUNT(*) AS n FROM custom_skill_targets WHERE skill = ?")
      .get(finalSkill) as { n: number }
  ).n;
  let targetId = `${finalSkill}.custom-${n + 1}`;
  while (getTarget(targetId)) targetId = `${finalSkill}.custom-${Number(targetId.split("-").pop()) + 1}`;
  db.transaction(() => {
    db.prepare("INSERT INTO custom_skill_targets (id, skill, statement) VALUES (?, ?, ?)").run(
      targetId,
      finalSkill,
      clean
    );
    moveSuggestionTags(db, id, targetId, finalSkill);
    db.prepare("UPDATE target_suggestions SET status = 'approved', target_id = ? WHERE id = ?").run(
      targetId,
      id
    );
  })();
  return targetId;
}

/**
 * Point a suggestion's tags at a target. They take the target's skill unless the
 * same question already has a tag for it (UNIQUE submission+question+skill), in
 * which case they keep their original skill and still record the target.
 */
function moveSuggestionTags(
  db: ReturnType<typeof getDb>,
  suggestionId: number,
  targetId: string,
  skill: string
): void {
  db.prepare(
    `UPDATE question_skill_tags SET target = @target, skill = @skill, suggestion_id = NULL
     WHERE suggestion_id = @sid
       AND (skill = @skill OR NOT EXISTS (
         SELECT 1 FROM question_skill_tags o
         WHERE o.submission_id = question_skill_tags.submission_id
           AND o.question_id = question_skill_tags.question_id
           AND o.skill = @skill))`
  ).run({ target: targetId, skill, sid: suggestionId });
  db.prepare(
    "UPDATE question_skill_tags SET target = ?, suggestion_id = NULL WHERE suggestion_id = ?"
  ).run(targetId, suggestionId);
}

/** Merging says "this is an existing target": its mistakes join that target's count. */
export function mergeSuggestion(id: number, targetId: string): boolean {
  const db = getDb();
  const suggestion = getSuggestion(id);
  const target = getTarget(targetId);
  if (!suggestion || suggestion.status !== "open" || !target) return false;
  db.transaction(() => {
    moveSuggestionTags(db, id, target.id, target.skill);
    db.prepare("UPDATE target_suggestions SET status = 'merged', target_id = ? WHERE id = ?").run(
      target.id,
      id
    );
  })();
  return true;
}

/** Rejecting says "not a target worth tracking": its mistakes leave the trends but keep their notes. */
export function rejectSuggestion(id: number): boolean {
  const db = getDb();
  const suggestion = getSuggestion(id);
  if (!suggestion || suggestion.status !== "open") return false;
  db.transaction(() => {
    db.prepare(
      "UPDATE question_skill_tags SET target = ?, suggestion_id = NULL WHERE suggestion_id = ?"
    ).run(TARGET_TOPIC, id);
    db.prepare("UPDATE target_suggestions SET status = 'rejected' WHERE id = ?").run(id);
  })();
  return true;
}

// ---------------------------------------------------------------------------
// Matching saved mistakes to targets
// ---------------------------------------------------------------------------

export type UnmatchedMistake = { skill: string; quote: string; rows: number };

/** Distinct (skill, note) pairs on mistakes not yet matched to a target. */
export function listUnmatchedMistakes(): UnmatchedMistake[] {
  return getDb()
    .prepare(
      `SELECT skill, quote, COUNT(*) AS rows FROM question_skill_tags
       WHERE target IS NULL AND quote != ''
       GROUP BY skill, quote ORDER BY skill, quote`
    )
    .all() as UnmatchedMistake[];
}

/** Mistakes with no note cannot be matched; they are left out of the count too. */
export function countUnmatchedMistakes(): number {
  return (
    getDb()
      .prepare("SELECT COUNT(*) AS n FROM question_skill_tags WHERE target IS NULL AND quote != ''")
      .get() as { n: number }
  ).n;
}

/**
 * Writes one match to every mistake with that skill and note. A match to a real
 * target also moves the mistake to that target's skill, so the target list is the
 * single source of truth for where a slip belongs.
 */
export function applyMatch(
  from: { skill: string; quote: string },
  match: { target: string; skill?: string; suggestionId?: number | null }
): void {
  const db = getDb();
  const params = {
    target: match.target,
    skill: match.skill ?? from.skill,
    suggestion: match.suggestionId ?? null,
    fromSkill: from.skill,
    quote: from.quote,
  };
  db.transaction(() => {
    // Re-skill the tag to the target's skill, unless the same question already
    // carries a tag for that skill (UNIQUE submission+question+skill).
    db.prepare(
      `UPDATE question_skill_tags SET target = @target, skill = @skill, suggestion_id = @suggestion
       WHERE skill = @fromSkill AND quote = @quote AND target IS NULL
         AND (@skill = @fromSkill OR NOT EXISTS (
           SELECT 1 FROM question_skill_tags o
           WHERE o.submission_id = question_skill_tags.submission_id
             AND o.question_id = question_skill_tags.question_id
             AND o.skill = @skill))`
    ).run(params);
    // Any left (would collide): still record the target, keep the original skill.
    db.prepare(
      `UPDATE question_skill_tags SET target = @target, suggestion_id = @suggestion
       WHERE skill = @fromSkill AND quote = @quote AND target IS NULL`
    ).run({
      target: params.target,
      suggestion: params.suggestion,
      fromSkill: params.fromSkill,
      quote: params.quote,
    });
  })();
}

/** Every mistake matched to a real target, for the trends. */
export type MatchedMistake = {
  id: number;
  submission_id: number;
  question_id: number;
  skill: string;
  target: string;
  quote: string;
};

export function listMatchedMistakes(submissionId: number): MatchedMistake[] {
  return getDb()
    .prepare(
      `SELECT id, submission_id, question_id, skill, target, quote FROM question_skill_tags
       WHERE submission_id = ? AND target IS NOT NULL AND target NOT IN ('other', 'topic')`
    )
    .all(submissionId) as MatchedMistake[];
}
