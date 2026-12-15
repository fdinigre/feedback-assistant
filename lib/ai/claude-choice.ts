/**
 * Which Claude model does each kind of work, and how hard it thinks — chosen in
 * Settings, the way Gemini's effort is (lib/ai/effort.ts).
 *
 * Until December 2026 the main steps named no model, so they ran on whatever the
 * `claude` command defaulted to on that Mac that week. The log showed the result:
 * reading the same kind of paper took a median of 32 seconds one week and 261
 * another. Naming the model and the effort makes a step take the same time, and
 * mark the same way, from one week to the next.
 *
 * "default" leaves a step to the command, exactly as before. Reading and marking
 * start there: changing what reads or marks a paper is the teacher's decision,
 * after comparing a paper she has already marked. Writing and setup start on the
 * faster model (her decision of 10 Dec 2026): a report is written from marks that
 * are already settled, and everything setup proposes she checks line by line.
 *
 * A step that names its own model in code (sorting mistakes into a fixed list
 * runs on the small one) keeps it whatever is chosen here.
 *
 * No imports: the Settings form uses the labels and choices too.
 */

export const CLAUDE_KINDS = ["reading", "marking", "writing", "setup"] as const;
export type ClaudeKind = (typeof CLAUDE_KINDS)[number];

export const CLAUDE_MODELS = ["default", "opus", "sonnet", "haiku"] as const;
export type ClaudeModel = (typeof CLAUDE_MODELS)[number];

export const CLAUDE_EFFORTS = ["default", "low", "medium", "high"] as const;
export type ClaudeEffort = (typeof CLAUDE_EFFORTS)[number];

/** What each kind of work runs on until something else is chosen in Settings. */
export const CLAUDE_MODEL_DEFAULT: Record<ClaudeKind, ClaudeModel> = {
  reading: "default",
  marking: "default",
  writing: "sonnet",
  setup: "sonnet",
};

export const CLAUDE_MODEL_KEY = (kind: ClaudeKind) => `claude_model_${kind}`;
export const CLAUDE_EFFORT_KEY = (kind: ClaudeKind) => `claude_effort_${kind}`;

/** Requests made while setting an assessment up — the same list Gemini's effort uses. */
const SETUP = new Set([
  "atl-suggest",
  "guide-read",
  "myp-paper-vision",
  "myp-paper-extract",
  "myp-worked-solutions-vision",
  "task-document-vision",
  "task-document-rubrics",
  "fm-propose-key",
  "ms-parse",
  "dp-match-targets",
  "dp-cover-targets",
]);

/** Reading what a student handed in, before anything is judged. */
const READING = new Set(["paper-version", "transcribe", "transcribe-reread", "transcribe-page", "project-read-pages", "ia-math-check"]);

/**
 * The kind of work a request is. Judging student work against a markscheme or a
 * rubric is "marking"; anything not recognised is "writing" (reports, comments,
 * summaries), the kind where a faster model costs least.
 */
export function claudeKindOf(purpose: string): ClaudeKind {
  if (SETUP.has(purpose)) return "setup";
  if (READING.has(purpose)) return "reading";
  if (/^(grade-|project-level-|ia-draft-feedback-[A-Z]$|ia-final-marks|ia-final-followup|ia-calibration)/.test(purpose)) return "marking";
  return "writing";
}

export function parseClaudeModel(value: unknown): ClaudeModel | null {
  return typeof value === "string" && (CLAUDE_MODELS as readonly string[]).includes(value) ? (value as ClaudeModel) : null;
}

export function parseClaudeEffort(value: unknown): ClaudeEffort | null {
  return typeof value === "string" && (CLAUDE_EFFORTS as readonly string[]).includes(value) ? (value as ClaudeEffort) : null;
}
