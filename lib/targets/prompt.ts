import "server-only";

import { computeFocusTargets } from "@/lib/targets/trends";

/**
 * The prior-knowledge targets a student's feedback should build on, as a block
 * for a report prompt ("" when there are none). The wording is the fixed "I can"
 * statement, so a student reads about the same habit in the same words from one
 * report to the next; the AI is told to use it rather than describe the slip
 * afresh. Context, not a rule: the teacher's own instructions still decide the
 * shape of the report. Reading the targets never stops a report being written.
 */
export function focusTargetsPromptBlock(studentId: number, pseudonym: string): string {
  let focus;
  try {
    focus = computeFocusTargets(studentId, 3);
  } catch {
    return "";
  }
  if (focus.length === 0) return "";
  const lines = focus
    .map(
      (f) =>
        `- ${f.statement} (${f.tasks} task${f.tasks === 1 ? "" : "s"} so far${
          f.activeNow ? ", still on the latest paper" : ", not on the latest paper"
        })`
    )
    .join("\n");
  return `
PRIOR-KNOWLEDGE FOCUS TARGETS for ${pseudonym} (fixed learning targets, matched from this student's marking across tasks):
${lines}
Where one of these shows up in THIS paper's evidence, name it in Areas for Improvement and make it an Actionable
Step in exactly its "I can" wording, so the student hears the same target each time. A target marked "not on the
latest paper" may be mentioned as progress if this paper shows it handled well. Use at most two, never invent
others, never quote counts of tasks to the student, and say nothing about them if the evidence does not support it.
`;
}
