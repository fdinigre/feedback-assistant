import { NextResponse } from "next/server";
import { AlreadyRunningError } from "@/lib/runs/registry";
import { runStageForPaper } from "@/lib/runs/stage-jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/pipeline/report  Body: { submissionId: number } */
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

  try {
    // Branch by the submission's assessment programme — DP assessments get the
    // DP-specific report generator (mark boundaries, learning targets, Year 1 +
    // in-app DP history correlation); MYP flow is unchanged below.
    const result = await runStageForPaper("report", submissionId);
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof AlreadyRunningError) {
      return NextResponse.json({ error: err.message, alreadyRunning: true }, { status: 423 });
    }
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
