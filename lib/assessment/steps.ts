// The five steps every assessment goes through, and where this one stands on each.
// Pure: the page hands in what setup is missing and each submission's status.

import type { SubmissionStatus } from "@/lib/types";

export type StepKey = "setup" | "upload" | "mark" | "review" | "share";
export type StepState = "done" | "current" | "todo";
export type AssessmentStep = {
  key: StepKey;
  number: number;
  title: string;
  /** A few words on where this step stands: "Done", "3 to mark", "6 of 24". */
  detail: string;
  state: StepState;
};

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function buildSteps(input: { missing: string[]; statuses: SubmissionStatus[] }): AssessmentStep[] {
  const active = input.statuses.filter((s) => s !== "absent");
  const count = (...which: SubmissionStatus[]) => active.filter((s) => which.includes(s)).length;
  const total = active.length;
  const unassigned = count("uploaded");
  const toMark = count("uploaded", "assigned", "transcribed");
  const reviewed = count("reviewed");

  const setupDone = input.missing.length === 0;
  const uploadDone = total > 0 && unassigned === 0;
  const markDone = total > 0 && toMark === 0;
  const reviewDone = total > 0 && reviewed === total;

  const steps: Omit<AssessmentStep, "state">[] = [
    {
      key: "setup",
      number: 1,
      title: "Set up",
      detail: setupDone ? "Done" : `${plural(input.missing.length, "thing", "things")} missing`,
    },
    {
      key: "upload",
      number: 2,
      title: "Upload",
      detail:
        total === 0
          ? "No papers yet"
          : unassigned > 0
            ? `${unassigned} to assign`
            : plural(total, "paper", "papers"),
    },
    {
      key: "mark",
      number: 3,
      title: "Mark",
      detail: total === 0 ? "After upload" : markDone ? "Done" : `${toMark} to mark`,
    },
    {
      key: "review",
      number: 4,
      title: "Review",
      detail: total === 0 ? "After marking" : `${reviewed} of ${total}`,
    },
    {
      key: "share",
      number: 5,
      title: "Share",
      detail: reviewed === 0 ? "After review" : `${plural(reviewed, "report", "reports")} ready`,
    },
  ];
  const done = [setupDone, uploadDone, markDone, reviewDone, false];
  // The step to do now is the first one not finished; once everything is reviewed, that is Share.
  const current = done.findIndex((d) => !d);
  return steps.map((s, i) => ({ ...s, state: done[i] ? "done" : i === current ? "current" : "todo" }));
}

/** Where each step lives. Upload to Share are parts of one page, reached by anchor. */
export function stepHref(assessmentId: number, key: StepKey): string {
  return key === "setup"
    ? `/assessments/${assessmentId}/setup`
    : `/assessments/${assessmentId}/submissions#${key}`;
}
