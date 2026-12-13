import "server-only";

// "Run the class in stages", kept in the app's server: a stage keeps going when
// the page is left or reloaded, the page picks it up again on return, and a second
// start for the same assessment is refused while one is going.

import { getAssessment, getReport, getSubmission } from "@/lib/db/queries";
import { UnresolvedFlagsError } from "@/lib/pipeline/grade";
import { UnresolvedFlagsError as DpUnresolvedFlagsError } from "@/lib/pipeline/grade-dp";
import type { RunStage } from "./registry";
import { runStageForPaper } from "./stage-jobs";

export type RunPhase = "queued" | "working" | "done" | "flags" | "error" | "skipped";

/**
 * "all" takes each paper as far as it can go in one run: read, then marked, then
 * its report written, skipping whatever that paper already has. Possible since
 * marking stopped waiting for unreadable parts (December 2026): nothing between
 * the steps needs the teacher any more, so she can start it and come back to a
 * class that is ready to review.
 */
export type ClassStage = RunStage | "all";

export type AssessmentRun = {
  assessmentId: number;
  title: string;
  stage: ClassStage;
  items: { submissionId: number; phase: RunPhase; detail: string }[];
  startedAt: string;
  finishedAt?: string;
  stopRequested: boolean;
};

/**
 * Students worked on at once. How many AI requests are really in flight is decided
 * by the one queue every request goes through (lib/ai/queue.ts, set in Settings),
 * so this only has to be large enough to keep that queue fed.
 */
const AT_ONCE = 5;

const store = globalThis as unknown as { __assessmentRuns?: Map<number, AssessmentRun> };
function runs(): Map<number, AssessmentRun> {
  if (!store.__assessmentRuns) store.__assessmentRuns = new Map();
  return store.__assessmentRuns;
}

export function assessmentRun(assessmentId: number): AssessmentRun | null {
  return runs().get(assessmentId) ?? null;
}

export function activeAssessmentRuns(): AssessmentRun[] {
  return [...runs().values()].filter((r) => !r.finishedAt);
}

export function startAssessmentRun(
  assessmentId: number,
  stage: ClassStage,
  submissionIds: number[]
): { run?: AssessmentRun; error?: string } {
  const existing = runs().get(assessmentId);
  if (existing && !existing.finishedAt) {
    return { error: "A stage is already running for this assessment. Wait for it to finish, or stop it." };
  }
  if (submissionIds.length === 0) return { error: "No students to run." };
  const assessment = getAssessment(assessmentId);
  if (!assessment) return { error: "Assessment not found." };
  const run: AssessmentRun = {
    assessmentId,
    title: assessment.title,
    stage,
    items: submissionIds.map((submissionId) => ({ submissionId, phase: "queued", detail: "" })),
    startedAt: new Date().toISOString(),
    stopRequested: false,
  };
  runs().set(assessmentId, run);
  void process(run);
  return { run };
}

export function stopAssessmentRun(assessmentId: number): void {
  const run = runs().get(assessmentId);
  if (run && !run.finishedAt) run.stopRequested = true;
}

/** One paper through every step it still needs, saying which one it is on. */
async function runEveryStage(run: AssessmentRun, item: AssessmentRun["items"][number]): Promise<void> {
  const status = () => getSubmission(item.submissionId)?.status;
  if (status() === "assigned") {
    item.detail = "Reading…";
    await runStageForPaper("transcribe", item.submissionId);
  }
  if (run.stopRequested) return;
  if (status() === "transcribed") {
    item.detail = "Marking…";
    await runStageForPaper("grade", item.submissionId);
  }
  if (run.stopRequested) return;
  const now = status();
  if ((now === "graded" || now === "reviewed") && !getReport(item.submissionId)) {
    item.detail = "Writing the report…";
    await runStageForPaper("report", item.submissionId);
  }
}

async function process(run: AssessmentRun): Promise<void> {
  let next = 0;
  async function worker() {
    while (!run.stopRequested && next < run.items.length) {
      const item = run.items[next++];
      item.phase = "working";
      try {
        if (run.stage === "all") await runEveryStage(run, item);
        else await runStageForPaper(run.stage, item.submissionId);
        item.phase = "done";
        item.detail = "";
      } catch (err) {
        if (err instanceof UnresolvedFlagsError || err instanceof DpUnresolvedFlagsError) {
          item.phase = "flags";
          item.detail = "Illegible spots — resolve on the Review page, then grade again.";
        } else {
          item.phase = "error";
          item.detail = (err as Error).message || "Failed.";
        }
      }
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, run.items.length) }, worker));
  } finally {
    for (const item of run.items) if (item.phase === "queued") item.phase = "skipped";
    run.finishedAt = new Date().toISOString();
  }
}
