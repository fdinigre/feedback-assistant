import "server-only";

import { getClass } from "@/lib/db/queries";
import type { AssessmentRow } from "@/lib/types";

/** The subject of the class sitting this assessment; null = not set, which behaves as mathematics. */
export function subjectKeyOf(assessment: Pick<AssessmentRow, "class_id">): string | null {
  return assessment.class_id !== null ? getClass(assessment.class_id)?.subject ?? null : null;
}
