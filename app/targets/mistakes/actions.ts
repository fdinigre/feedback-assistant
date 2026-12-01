"use server";

import { revalidatePath } from "next/cache";

import {
  addMistakeCategory,
  deleteMistakeCategory,
  updateMistakeCategory,
  type MistakeCategoryInput,
} from "@/lib/db/mistake-categories";
import { suggestMistakeCategories } from "@/lib/errors/suggest-categories";

export type CategoryState = { saved: number; error: string | null };
export type SuggestState = { added: number | null; error: string | null };

function refresh(): void {
  revalidatePath("/targets/mistakes");
  revalidatePath("/assessments", "layout");
  revalidatePath("/students", "layout");
}

function read(formData: FormData): MistakeCategoryInput | null {
  const name = String(formData.get("name") ?? "").trim().slice(0, 120);
  if (!name) return null;
  return {
    name,
    about: formData.get("about") === "question" ? "question" : "maths",
    definition: String(formData.get("definition") ?? "").trim().slice(0, 500),
    notThis: String(formData.get("notThis") ?? "").trim().slice(0, 500),
  };
}

/** Saves one kind of mistake: a new one when `id` is null, otherwise a rewording (which also approves a suggestion). */
export async function saveCategoryAction(
  id: string | null,
  prev: CategoryState,
  formData: FormData
): Promise<CategoryState> {
  const input = read(formData);
  if (!input) return { saved: prev.saved, error: "Give it a name." };
  if (id) updateMistakeCategory(id, input);
  else addMistakeCategory(input);
  refresh();
  return { saved: prev.saved + 1, error: null };
}

export async function deleteCategoryAction(id: string): Promise<void> {
  deleteMistakeCategory(id);
  refresh();
}

export async function suggestCategoriesAction(_prev: SuggestState): Promise<SuggestState> {
  try {
    const result = await suggestMistakeCategories();
    refresh();
    return { added: result.added, error: result.error };
  } catch (err) {
    return { added: null, error: (err as Error).message };
  }
}
