import { NextResponse } from "next/server";
import { generateStudentFeedback, MissingFeedbackError } from "@/lib/ia/student-feedback";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/ia/draft-feedback/student-feedback  Body: { explorationId: number }
 * Writes the per-criterion student feedback from the latest (reviewed) draft feedback.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { explorationId?: number } | null;
  if (!body || typeof body.explorationId !== "number") {
    return NextResponse.json({ error: "explorationId (number) is required." }, { status: 400 });
  }
  try {
    const output = await generateStudentFeedback(body.explorationId);
    return NextResponse.json({ output });
  } catch (err) {
    if (err instanceof MissingFeedbackError) {
      return NextResponse.json({ error: err.message }, { status: 409 });
    }
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
