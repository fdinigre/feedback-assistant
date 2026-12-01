import { NextResponse } from "next/server";
import { AlreadyRunningError } from "@/lib/runs/registry";
import { runStageForPaper } from "@/lib/runs/stage-jobs";
import { UnresolvedFlagsError } from "@/lib/pipeline/grade";
import { setupBlockFor } from "@/lib/pipeline/setup-gate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/pipeline/grade  Body: { submissionId: number } */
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

  // Nothing is sent to the AI for an assessment whose setup is not finished.
  const block = setupBlockFor(submissionId);
  if (block) return NextResponse.json(block, { status: 409 });

  try {
    // A project has no questions to mark: its criteria are judged on the work as read.
    // The same step a class run uses, recorded while it runs so it cannot start twice.
    const result = await runStageForPaper("grade", submissionId);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof AlreadyRunningError) {
      return NextResponse.json({ error: err.message, alreadyRunning: true }, { status: 423 });
    }
    if (err instanceof UnresolvedFlagsError) {
      // Precondition failed: illegible flags still need the teacher.
      return NextResponse.json(
        { error: err.message, unresolvedFlags: err.flags },
        { status: 409 }
      );
    }
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
