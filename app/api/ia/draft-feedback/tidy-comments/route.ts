import { NextResponse } from "next/server";
import { tidyStudentComments } from "@/lib/ia/student-comments";
import { MissingFeedbackError } from "@/lib/ia/student-feedback-errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/ia/draft-feedback/tidy-comments  Body: { explorationId: number }
 * Rewrites the margin comments for the student (plain wording, repeats folded into
 * one). Levels, checklist, written feedback and approval are left as they are.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { explorationId?: number } | null;
  if (!body || typeof body.explorationId !== "number") {
    return NextResponse.json({ error: "explorationId (number) is required." }, { status: 400 });
  }
  try {
    return NextResponse.json(await tidyStudentComments(body.explorationId));
  } catch (err) {
    if (err instanceof MissingFeedbackError) return NextResponse.json({ error: err.message }, { status: 409 });
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
