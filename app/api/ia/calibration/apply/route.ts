import { NextResponse } from "next/server";
import { applyCalibrationNotes, MissingFeedbackError } from "@/lib/ia/calibration";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/ia/calibration/apply  Body: { explorationId: number; indexes: number[] } — adds chosen proposed notes to the calibration file. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { explorationId?: number; indexes?: number[] } | null;
  if (!body || typeof body.explorationId !== "number" || !Array.isArray(body.indexes)) {
    return NextResponse.json({ error: "explorationId (number) and indexes (number[]) are required." }, { status: 400 });
  }
  try {
    const review = applyCalibrationNotes(body.explorationId, body.indexes.filter((i) => Number.isInteger(i)));
    return NextResponse.json({ review });
  } catch (err) {
    if (err instanceof MissingFeedbackError) return NextResponse.json({ error: err.message }, { status: 409 });
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
