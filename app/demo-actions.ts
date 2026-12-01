"use server";

import { revalidatePath } from "next/cache";
import { loadDemo, removeDemo } from "@/lib/demo/seed";

/** Loads the demo class (invented students, one marked test). Sends nothing to an AI. */
export async function loadDemoAction(): Promise<void> {
  loadDemo();
  revalidatePath("/", "layout");
}

/** Removes the demo class and everything under it; real classes are untouched. */
export async function removeDemoAction(): Promise<void> {
  removeDemo();
  revalidatePath("/", "layout");
}
