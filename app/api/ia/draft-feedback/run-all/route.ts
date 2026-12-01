import { NextResponse } from "next/server";
import { clearDraftRun, draftRunStatus, startDraftRun } from "@/lib/ia/draft-pipeline";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/ia/draft-feedback/run-all  Body: { explorationId }  — starts the whole round in the
 * background (math check → criteria → student feedback, + comparison) and returns at once.
 * GET  /api/ia/draft-feedback/run-all?explorationId=1  — its state; a finished run is handed over
 * with its result and then forgotten, so the screen takes it exactly once.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { explorationId?: number } | null;
  if (!body || typeof body.explorationId !== "number") {
    return NextResponse.json({ error: "explorationId (number) is required." }, { status: 400 });
  }
  const run = startDraftRun(body.explorationId);
  return NextResponse.json({ run: { ...run, result: undefined } });
}

export async function GET(request: Request) {
  const explorationId = Number(new URL(request.url).searchParams.get("explorationId"));
  if (!Number.isInteger(explorationId)) return NextResponse.json({ error: "explorationId is required." }, { status: 400 });
  const run = draftRunStatus(explorationId);
  if (run && run.state !== "running") clearDraftRun(explorationId);
  return NextResponse.json({ run });
}
