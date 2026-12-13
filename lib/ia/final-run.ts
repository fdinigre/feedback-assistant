import "server-only";
import { generateFinalMarks, type FinalRunStage } from "@/lib/ia/marking";
import type { IaOutputRow } from "@/lib/types";

// Marking one final takes minutes (math recheck, follow-up, marking), so it runs in
// the app and not in the request that started it: the page polls for it, and
// closing the page or losing the connection does not lose the work. One run per
// exploration, kept on globalThis like the draft runs (lib/ia/draft-pipeline.ts).

export type FinalRun = {
  explorationId: number;
  startedAt: string;
  finishedAt?: string;
  stage: FinalRunStage;
  state: "running" | "done" | "error";
  output?: IaOutputRow;
  error?: string;
};

const store = globalThis as unknown as { __iaFinalRuns?: Map<number, FinalRun> };
function runs(): Map<number, FinalRun> {
  if (!store.__iaFinalRuns) store.__iaFinalRuns = new Map();
  return store.__iaFinalRuns;
}

export function finalRunStatus(explorationId: number): FinalRun | null {
  return runs().get(explorationId) ?? null;
}

/** Forgets a finished run once the screen has taken its result. */
export function clearFinalRun(explorationId: number): void {
  const r = runs().get(explorationId);
  if (r && r.state !== "running") runs().delete(explorationId);
}

export function startFinalRun(explorationId: number): FinalRun {
  const existing = runs().get(explorationId);
  if (existing && existing.state === "running") return existing;
  const run: FinalRun = { explorationId, startedAt: new Date().toISOString(), stage: "math", state: "running" };
  runs().set(explorationId, run);
  void generateFinalMarks(explorationId, (stage) => {
    run.stage = stage;
  })
    .then((output) => {
      run.output = output;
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
