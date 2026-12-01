"use server";

import { revalidatePath } from "next/cache";
import { approveSuggestion, mergeSuggestion, rejectSuggestion } from "@/lib/db/skill-targets";

/** The teacher accepts a suggested slip as a new target, wording edited if she likes. */
export async function approveSuggestionAction(id: number, formData: FormData): Promise<void> {
  const statement = String(formData.get("statement") ?? "").trim();
  if (!/^I can /.test(statement)) return;
  approveSuggestion(id, statement.slice(0, 240));
  revalidatePath("/targets");
}

/** She says it is an existing target: its mistakes join that target's count. */
export async function mergeSuggestionAction(id: number, formData: FormData): Promise<void> {
  const targetId = String(formData.get("target") ?? "");
  if (!targetId) return;
  mergeSuggestion(id, targetId);
  revalidatePath("/targets");
}

/** She says it is not worth tracking: its mistakes leave the trends but keep their notes. */
export async function rejectSuggestionAction(id: number): Promise<void> {
  rejectSuggestion(id);
  revalidatePath("/targets");
}
