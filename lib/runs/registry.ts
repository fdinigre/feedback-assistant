import "server-only";

// What the app is working on right now, kept in the app's server (not a browser
// tab), so leaving or reloading a page neither stops the work nor hides it. One
// paper is never worked on twice at once for the same step. Kept on globalThis so
// it survives the dev server reloading this module; it lasts as long as the app
// runs, like the IA class run.

export type RunStage = "transcribe" | "grade" | "report" | "errorTags";

export type PaperJob = {
  submissionId: number;
  assessmentId: number;
  stage: RunStage;
  startedAt: string;
};

const store = globalThis as unknown as { __paperJobs?: Map<string, PaperJob> };
function jobs(): Map<string, PaperJob> {
  if (!store.__paperJobs) store.__paperJobs = new Map();
  return store.__paperJobs;
}

const key = (submissionId: number, stage: RunStage) => `${submissionId}:${stage}`;

/** Thrown when the same paper is already being worked on for the same step. */
export class AlreadyRunningError extends Error {
  constructor(stage: RunStage) {
    super(
      `This paper is already being ${
        stage === "transcribe" ? "transcribed" : stage === "grade" ? "graded" : stage === "report" ? "reported on" : "sorted"
      } — it was started earlier, perhaps from another page. Wait for it to finish.`
    );
  }
}

/** Runs `fn` as this paper's job for this step, refusing a second one while it runs. */
export async function withPaperJob<T>(
  submissionId: number,
  assessmentId: number,
  stage: RunStage,
  fn: () => Promise<T>
): Promise<T> {
  const k = key(submissionId, stage);
  if (jobs().has(k)) throw new AlreadyRunningError(stage);
  jobs().set(k, { submissionId, assessmentId, stage, startedAt: new Date().toISOString() });
  try {
    return await fn();
  } finally {
    jobs().delete(k);
  }
}

export function listPaperJobs(): PaperJob[] {
  return [...jobs().values()];
}

export function paperJobsFor(submissionId: number): PaperJob[] {
  return listPaperJobs().filter((j) => j.submissionId === submissionId);
}
