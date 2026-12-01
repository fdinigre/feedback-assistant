import { NextResponse } from "next/server";
import { AlreadyRunningError } from "@/lib/runs/registry";
import { runStageForPaper } from "@/lib/runs/stage-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/pipeline/error-tags  Body: { submissionId: number } */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }

  const { submissionId } = (body ?? {}) as { submissionId?: number };
  if (typeof submissionId !== "number") {
    return NextResponse.json({ error: "provide submissionId (number)" }, { status: 400 });
  }

  // A paper sorted for mistake kinds before core skills existed only needs the
  // skills: its mistake counts have already been read, and re-running them would
  // shuffle them for nothing. Anything else is a full sort, including a re-run.
  try {
    return NextResponse.json(await runStageForPaper("errorTags", submissionId));
  } catch (err) {
    if (err instanceof AlreadyRunningError) {
      return NextResponse.json({ error: err.message, alreadyRunning: true }, { status: 423 });
    }
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
