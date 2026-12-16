import "server-only";

import { getAppSetting, setAppSetting } from "@/lib/db/queries";
import { DEFAULT_STYLE, type CommentStyle } from "@/lib/report-comments/prompt";

/**
 * The teacher's own rules for report comments and her example comment, edited
 * in Settings. Empty means the default. The fixed rules (privacy, limits, no
 * comparison) are not stored: they are always in the prompt.
 */

const RULES_KEY = "report_comment_rules";
const EXAMPLE_KEY = "report_comment_example";
export const STYLE_MAX = 6000;

export function getCommentStyle(): CommentStyle & { customRules: boolean; customExample: boolean } {
  const rules = getAppSetting(RULES_KEY)?.trim() ?? "";
  const example = getAppSetting(EXAMPLE_KEY);
  return {
    rules: rules || DEFAULT_STYLE.rules,
    // An example saved empty on purpose means "no example".
    example: example ?? DEFAULT_STYLE.example,
    customRules: !!rules,
    customExample: example != null,
    models: listCommentModels().map((m) => ({ text: m.text, before: m.before })),
    lessons: getCommentLessons(),
  };
}

export function saveCommentStyle(style: CommentStyle): void {
  setAppSetting(RULES_KEY, style.rules.trim());
  setAppSetting(EXAMPLE_KEY, style.example.trim());
}

export function resetCommentStyle(): void {
  // Saved empty rules fall back to the default; the example is set back to the default text.
  setAppSetting(RULES_KEY, "");
  setAppSetting(EXAMPLE_KEY, DEFAULT_STYLE.example);
}

/**
 * Comments she rewrote and marked as models: the drafts that follow are written
 * to read like them. Stored with {{NAME}} for the name; one per student and
 * semester, so marking a comment again replaces the earlier version.
 */
const MODELS_KEY = "report_comment_models";
export const MODELS_MAX = 20;

export type CommentModel = {
  id: string;
  text: string;
  /** The draft that was there before she replaced it, when there was one: the "before" of a before-and-after pair. */
  before?: string;
  studentId: number;
  semester: string;
  className: string;
  addedAt: string;
};

export function listCommentModels(): CommentModel[] {
  try {
    const parsed = JSON.parse(getAppSetting(MODELS_KEY) ?? "[]") as CommentModel[];
    return Array.isArray(parsed) ? parsed.filter((m) => typeof m?.text === "string" && m.text.trim()) : [];
  } catch {
    return [];
  }
}

/** Newest first; the oldest drop off past MODELS_MAX. */
export function addCommentModel(model: Omit<CommentModel, "id" | "addedAt">): void {
  const rest = listCommentModels().filter((m) => !(m.studentId === model.studentId && m.semester === model.semester));
  const entry: CommentModel = { ...model, id: `${model.studentId}-${model.semester}`, addedAt: new Date().toISOString() };
  setAppSetting(MODELS_KEY, JSON.stringify([entry, ...rest].slice(0, MODELS_MAX)));
}

export function removeCommentModel(id: string): void {
  setAppSetting(MODELS_KEY, JSON.stringify(listCommentModels().filter((m) => m.id !== id)));
}

export function isCommentModel(studentId: number, semester: string): boolean {
  return listCommentModels().some((m) => m.studentId === studentId && m.semester === semester);
}

/** What she changes in drafts, learnt from her rewrites (lib/report-comments/learn.ts) and editable in Settings. */
const LESSONS_KEY = "report_comment_lessons";

export function getCommentLessons(): string {
  return getAppSetting(LESSONS_KEY)?.trim() ?? "";
}

export function saveCommentLessons(text: string): void {
  setAppSetting(LESSONS_KEY, text.trim());
}
