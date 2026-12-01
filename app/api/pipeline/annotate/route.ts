import { NextResponse } from "next/server";
import { annotateSubmission } from "@/lib/pipeline/annotate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/pipeline/annotate  Body: { submissionId: number }
 * Writes the margin comments for one marked paper (one AI call) and saves them.
 */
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
    return NextResponse.json(await annotateSubmission(submissionId));
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
