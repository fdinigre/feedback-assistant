"use server";

import { revalidatePath } from "next/cache";
import { approveLearningTarget, mergeLearningTarget, removeLearningTarget } from "@/lib/db/queries";
import { parseCourse } from "@/lib/learning-targets/library";

function refresh(): void {
  revalidatePath("/targets/library");
  revalidatePath("/assessments", "layout");
  revalidatePath("/classes", "layout");
  revalidatePath("/students", "layout");
}

/** A new wording joins the library under a course and unit, wording edited if she likes. */
export async function approveLearningTargetAction(id: number, formData: FormData): Promise<void> {
  const name = String(formData.get("name") ?? "").trim().slice(0, 240);
  const course = parseCourse(formData.get("course"));
  const unit = String(formData.get("unit") ?? "").trim().slice(0, 120);
  if (!name || !unit || !course) return;
  try {
    approveLearningTarget(id, { name, course, unit });
  } catch {
    // Same wording as an existing target: nothing changes, merge is the way.
  }
  refresh();
}

/** It is an existing target in other words: its questions move there, its wording is remembered. */
export async function mergeLearningTargetAction(id: number, formData: FormData): Promise<void> {
  const into = Number(formData.get("into"));
  if (!Number.isInteger(into) || into <= 0) return;
  mergeLearningTarget(id, into);
  refresh();
}

/** Off the list: deleted when no question uses it, otherwise back to waiting for approval. */
export async function removeLearningTargetAction(id: number): Promise<void> {
  removeLearningTarget(id);
  refresh();
}
