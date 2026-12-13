import { NextResponse } from "next/server";
import { clearFinalRun, finalRunStatus, startFinalRun } from "@/lib/ia/final-run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/ia/final-marks/run  Body: { explorationId }  — starts the finals process in the
 * background (math recheck + follow-up on the draft feedback → marks) and returns at once.
 * GET  /api/ia/final-marks/run?explorationId=1  — its state; a finished run is handed over
 * with its result and then forgotten, so the screen takes it exactly once.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { explorationId?: number } | null;
  if (!body || typeof body.explorationId !== "number") {
    return NextResponse.json({ error: "explorationId (number) is required." }, { status: 400 });
  }
  const run = startFinalRun(body.explorationId);
  return NextResponse.json({ run: { ...run, output: undefined } });
}

export async function GET(request: Request) {
  const explorationId = Number(new URL(request.url).searchParams.get("explorationId"));
  if (!Number.isInteger(explorationId)) return NextResponse.json({ error: "explorationId is required." }, { status: 400 });
  const run = finalRunStatus(explorationId);
  if (run && run.state !== "running") clearFinalRun(explorationId);
  return NextResponse.json({ run });
}
