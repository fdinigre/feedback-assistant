import "server-only";

// Rewrites the margin comments of an IA draft for the student: plain wording, and
// one comment where several said the same thing (lib/ia/merge-comments.ts). One AI
// call on the comments alone: nothing is judged again, no level, checklist item or
// written feedback changes, and the teacher's own notes are left as she wrote them.

import fs from "node:fs";
import path from "node:path";
import { collectMarks } from "@/lib/ia/annotate-pdf";
import { CATEGORY_STYLE, type TargetCategory } from "@/lib/ia/feedback-targets";
import { buildMergePrompt, readMerges } from "@/lib/ia/merge-comments";
import { parseRubricItems } from "@/lib/ia/rubric-items";
import { requireIaScheme, type IaSchemeInfo } from "@/lib/ia/scheme";
import { MissingFeedbackError } from "@/lib/ia/student-feedback-errors";
import { getIaExploration, getLatestIaOutput, getStudent, updateIaOutputContent } from "@/lib/db/queries";
import { getForbiddenNames, scrubOutput } from "@/lib/pipeline/guards";
import { runClaudeJson } from "@/lib/pipeline/run";
import type { IaDraftFeedback, IaOutputRow, IaStudentMerge } from "@/lib/types";

const RUBRIC_PATH = path.join(process.cwd(), "specs", "reference", "exploration-rubric-sl-v1.4.txt");

/** The groups for a feedback as it is stored now. Empty when the student's copy has no comments. */
export async function studentCommentGroups(args: {
  fb: IaDraftFeedback;
  scheme: IaSchemeInfo;
  pseudonym: string;
  forbiddenNames: string[];
}): Promise<IaStudentMerge[]> {
  const { fb, scheme, pseudonym, forbiddenNames } = args;
  const other = scheme.mathematics ? undefined : { criteria: scheme.criteria, total: scheme.total };
  const rubric = parseRubricItems(scheme.mathematics ? fs.readFileSync(RUBRIC_PATH, "utf-8") : (scheme.rubric ?? ""));
  // As stored: the hashes kept with each group are of the stored text, which is what the PDF route compares with.
  const marks = collectMarks(fb, rubric, "student", other).filter((m) => m.comment.trim());
  if (marks.length === 0) return [];
  const s = (t: string) => scrubOutput(t ?? "", forbiddenNames).text;
  const nameOf = (c: string) =>
    other?.criteria.find((x) => x.key === c)?.name ?? CATEGORY_STYLE[c as TargetCategory]?.name ?? c;
  const raw = await runClaudeJson<unknown>({
    purpose: "ia-student-comments",
    forbiddenNames,
    prompt: buildMergePrompt({
      pseudonym,
      subjectLabel: scheme.subjectLabel,
      // Names are taken out of what is sent; the stored comments are not touched.
      marks: marks.map((m) => ({ ...m, quote: s(m.quote), location: s(m.location), comment: s(m.comment) })),
      nameOf,
    }),
    model: "sonnet",
  });
  return readMerges(raw, marks, (t) => s(t).split(pseudonym).join("you").trim());
}

/**
 * Rewrites the comments of an exploration's latest draft feedback for the student
 * and stores them on that feedback. Its approval is left as it is: the levels and
 * the written feedback the teacher approved are not changed by this.
 */
export async function tidyStudentComments(explorationId: number): Promise<{ output: IaOutputRow; comments: number; merged: number }> {
  const exploration = getIaExploration(explorationId);
  if (!exploration) throw new Error(`tidyStudentComments: exploration ${explorationId} not found`);
  const student = getStudent(exploration.student_id);
  if (!student) throw new Error("tidyStudentComments: student not found");
  const scheme = requireIaScheme(student.id);
  const latest = getLatestIaOutput(explorationId, "draft_feedback");
  const fb = latest?.content as IaDraftFeedback | undefined;
  if (!latest || !fb || (fb.criteria?.length ?? 0) === 0) {
    throw new MissingFeedbackError("Generate the draft feedback first: the student's comments are written from it.");
  }
  const groups = await studentCommentGroups({
    fb,
    scheme,
    pseudonym: student.pseudonym,
    forbiddenNames: getForbiddenNames(student.class_id),
  });
  // Read again: the teacher may have saved an edit while the AI was writing.
  const now = (getLatestIaOutput(explorationId, "draft_feedback")?.content as IaDraftFeedback | undefined) ?? fb;
  const output = updateIaOutputContent(latest.id, { ...now, studentMerges: groups, studentMergesAt: new Date().toISOString() });
  if (!output) throw new Error("tidyStudentComments: could not save the comments.");
  return {
    output,
    comments: groups.length,
    merged: groups.filter((g) => g.members.length > 1).reduce((n, g) => n + g.members.length, 0),
  };
}
