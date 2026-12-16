"use server";

import { revalidatePath } from "next/cache";
import { getForbiddenNames, scrubOutput } from "@/lib/pipeline/guards";
import { removeCommentModel, resetCommentStyle, saveCommentLessons, saveCommentStyle, STYLE_MAX } from "@/lib/report-comments/style";
import { learnFromRewrites } from "@/lib/report-comments/learn";

export type CommentStyleState = { done: number; error: string | null; note: string | null };

/**
 * Saves her report comment rules and example. A class-list name in either, or
 * the stand-in "STUDENT", becomes {{NAME}}, so nothing identifying goes to the AI.
 */
export async function saveCommentStyleAction(prev: CommentStyleState, form: FormData): Promise<CommentStyleState> {
  if (form.get("reset") === "1") {
    resetCommentStyle();
    revalidatePath("/settings");
    return { done: prev.done + 1, error: null, note: "Back to the default ✓" };
  }
  const rules = String(form.get("rules") ?? "");
  const example = String(form.get("example") ?? "");
  if (rules.length > STYLE_MAX || example.length > STYLE_MAX) {
    return { ...prev, error: `Keep each box under ${STYLE_MAX.toLocaleString()} characters.` };
  }
  const forbidden = getForbiddenNames();
  const clean = (text: string) => scrubOutput(text.replace(/\bSTUDENT\b/g, "{{NAME}}"), forbidden);
  const r = clean(rules);
  const e = clean(example);
  saveCommentStyle({ rules: r.text, example: e.text });
  revalidatePath("/settings");
  const replaced = r.warnings.length + e.warnings.length;
  return {
    done: prev.done + 1,
    error: null,
    note: replaced ? `Saved ✓ (a student's name was replaced with {{NAME}})` : "Saved ✓",
  };
}

/** Takes one of her model comments off the list. */
export async function removeModelAction(id: string): Promise<void> {
  removeCommentModel(id);
  revalidatePath("/settings");
}

export type LessonsState = { done: number; error: string | null; note: string | null };

/** "Learn from my rewrites": one AI pass over her before-and-after pairs, saved as editable text. */
export async function learnLessonsAction(prev: LessonsState): Promise<LessonsState> {
  try {
    const { pairs } = await learnFromRewrites();
    revalidatePath("/settings");
    return { done: prev.done + 1, error: null, note: `Learnt from ${pairs} rewrites ✓ Read and edit the list below.` };
  } catch (err) {
    return { ...prev, error: err instanceof Error ? err.message : String(err) };
  }
}

/** Her edits to the learnt list; saved empty, it is no longer used. */
export async function saveLessonsAction(prev: LessonsState, form: FormData): Promise<LessonsState> {
  const text = String(form.get("lessons") ?? "");
  if (text.length > STYLE_MAX) return { ...prev, error: `Keep it under ${STYLE_MAX.toLocaleString()} characters.` };
  saveCommentLessons(scrubOutput(text.replace(/\bSTUDENT\b/g, "{{NAME}}"), getForbiddenNames()).text);
  revalidatePath("/settings");
  return { done: prev.done + 1, error: null, note: "Saved ✓" };
}
