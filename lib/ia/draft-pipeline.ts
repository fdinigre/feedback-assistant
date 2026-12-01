import "server-only";

import { generateDraftFeedback } from "@/lib/ia/feedback";
import { generateStudentFeedback } from "@/lib/ia/student-feedback";
import { compareWithTeacherMarking } from "@/lib/ia/calibration";
import { getIaExploration } from "@/lib/db/queries";
import { iaSchemeForStudent } from "@/lib/ia/scheme";
import type { IaCalibrationReview, IaDraftFeedback, IaOutputRow } from "@/lib/types";

export type PipelineResult = {
  output: IaOutputRow; // the draft feedback row, with the student feedback written into it
  review: IaCalibrationReview | null; // the comparison, when the teacher had written her own marking
  notes: string[]; // what did not fully succeed, in plain words (the rest still stands)
};

export type DraftRunStage = "math" | "criteria" | "summary" | "student";
export const STAGE_TEXT: Record<DraftRunStage, string> = {
  math: "Checking the mathematics…",
  criteria: "Judging the criteria…",
  summary: "Writing the cover note…",
  student: "Writing the student feedback (and the comparison)…",
};

export type DraftRun = {
  explorationId: number;
  startedAt: string;
  finishedAt?: string;
  stage: DraftRunStage;
  state: "running" | "done" | "error";
  result?: PipelineResult;
  error?: string;
};

// One run per exploration, kept on globalThis so it survives the dev server
// reloading this module and lives as long as the app does. The browser polls it, so
// closing the page or losing the connection does not lose the work.
const store = globalThis as unknown as { __iaDraftRuns?: Map<number, DraftRun> };
function runs(): Map<number, DraftRun> {
  if (!store.__iaDraftRuns) store.__iaDraftRuns = new Map();
  return store.__iaDraftRuns;
}

export function draftRunStatus(explorationId: number): DraftRun | null {
  return runs().get(explorationId) ?? null;
}

/** Forgets a finished run once the screen has taken its result. */
export function clearDraftRun(explorationId: number): void {
  const r = runs().get(explorationId);
  if (r && r.state !== "running") runs().delete(explorationId);
}

/**
 * The whole draft round in one go: math check (reused when already done on this
 * draft) → the five criteria and the cover note → the student's written feedback,
 * and, when the teacher has written her own marking of this draft, the comparison
 * with it — those last two at the same time. A later step failing leaves the
 * earlier ones saved and is reported, not thrown.
 */
export async function runDraftPipeline(explorationId: number, onStage?: (stage: DraftRunStage) => void): Promise<PipelineResult> {
  const notes: string[] = [];
  let output = await generateDraftFeedback(explorationId, onStage);
  const mathErr = (output.content as IaDraftFeedback).mathCheckError;
  if (mathErr) notes.push(`The math check failed (${mathErr}); the criteria were judged on the text alone.`);

  onStage?.("student");
  const exploration = getIaExploration(explorationId);
  // The comparison feeds the maths exploration's calibration notes.
  const hasMarking =
    !!exploration?.teacher_marking?.trim() && iaSchemeForStudent(exploration.student_id).mathematics;
  const [student, compare] = await Promise.allSettled([
    generateStudentFeedback(explorationId),
    hasMarking ? compareWithTeacherMarking(explorationId) : Promise.resolve(null),
  ]);
  if (student.status === "fulfilled") output = student.value;
  else notes.push(`The student feedback could not be written (${(student.reason as Error).message}) — use "Write student feedback".`);
  let review: IaCalibrationReview | null = null;
  if (compare.status === "fulfilled") review = compare.value;
  else notes.push(`The comparison with your marking failed (${(compare.reason as Error).message}) — use "Compare" in the calibration panel.`);
  return { output, review, notes };
}

/** Starts the pipeline in the background (or returns the run already going) and returns at once. */
export function startDraftRun(explorationId: number): DraftRun {
  const existing = runs().get(explorationId);
  if (existing && existing.state === "running") return existing;
  const run: DraftRun = { explorationId, startedAt: new Date().toISOString(), stage: "math", state: "running" };
  runs().set(explorationId, run);
  void runDraftPipeline(explorationId, (stage) => {
    run.stage = stage;
  })
    .then((result) => {
      run.result = result;
      run.state = "done";
    })
    .catch((err: Error) => {
      run.error = err.message;
      run.state = "error";
    })
    .finally(() => {
      run.finishedAt = new Date().toISOString();
    });
  return run;
}
