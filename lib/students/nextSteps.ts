import "server-only";

import { getReport, listStepTicks } from "@/lib/db/queries";
import { injectName } from "@/lib/render/names";
import { listGradedSubmissions } from "@/lib/students/shared";
import { buildStepList, type Step, type StepSource } from "@/lib/report/steps";
import type { StudentRow } from "@/lib/types";

export type NextSteps = {
  /** Still to do, in the order they were given. */
  open: Step[];
  /** Ticked by the teacher, or shown on a later paper. */
  done: Step[];
  /** The latest approved report the list was built from. */
  latestTitle: string;
} | null;

/**
 * The approved reports a student's next steps come from, oldest first. `before`
 * leaves out one submission and everything after it: what was open when that
 * paper's report is being written.
 */
function stepSources(studentId: number, before?: number): StepSource[] {
  const out: StepSource[] = [];
  for (const { assessment, submission } of listGradedSubmissions(studentId)) {
    if (before != null && submission.id === before) break;
    const report = getReport(submission.id);
    if (!report || report.status !== "approved") continue;
    out.push({
      submissionId: submission.id,
      title: assessment.title,
      steps: report.sections.actionableSteps ?? [],
      ...(report.sections.stepMeta ? { meta: report.sections.stepMeta } : {}),
      ...(report.sections.stepChecks ? { checks: report.sections.stepChecks } : {}),
    });
  }
  return out;
}

/** The steps still open when the report for `submissionId` is written (the teacher's ticks count as done). */
export function openStepsBefore(studentId: number, submissionId: number): Step[] {
  return buildStepList(stepSources(studentId, submissionId), listStepTicks(studentId)).open;
}

/** The running list for the student page: one list across assessments, with the names put in. */
export function computeNextSteps(studentId: number, student: StudentRow): NextSteps {
  const sources = stepSources(studentId);
  if (sources.length === 0) return null;
  const { open, done } = buildStepList(sources, listStepTicks(studentId));
  const named = (s: Step): Step => ({
    ...s,
    text: injectName(s.text, student.name, student.pseudonym),
    ...(s.lastCheck ? { lastCheck: { ...s.lastCheck, note: injectName(s.lastCheck.note, student.name, student.pseudonym) } } : {}),
  });
  return { open: open.map(named), done: done.map(named), latestTitle: sources[sources.length - 1].title };
}
