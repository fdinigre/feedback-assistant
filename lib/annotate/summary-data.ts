import "server-only";

import { listDescriptorChecks, listRubricDescriptors } from "@/lib/db/queries";
import { strandRows, type StrandRow } from "@/lib/annotate/summary";

/** The B and D strands of one paper as they are ticked now; empty when the task has neither. */
export function strandRowsFor(assessmentId: number, submissionId: number): StrandRow[] {
  const descriptors = listRubricDescriptors(assessmentId);
  if (descriptors.length === 0) return [];
  return strandRows(descriptors, listDescriptorChecks(submissionId));
}
