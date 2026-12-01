import { NextResponse } from "next/server";
import { compareWithTeacherMarking, MissingFeedbackError } from "@/lib/ia/calibration";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/ia/calibration/compare  Body: { explorationId: number } — compares the teacher's marking with the tool's feedback. */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { explorationId?: number } | null;
  if (!body || typeof body.explorationId !== "number") {
    return NextResponse.json({ error: "explorationId (number) is required." }, { status: 400 });
  }
  try {
    const review = await compareWithTeacherMarking(body.explorationId);
    return NextResponse.json({ review });
  } catch (err) {
    if (err instanceof MissingFeedbackError) return NextResponse.json({ error: err.message }, { status: 409 });
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
