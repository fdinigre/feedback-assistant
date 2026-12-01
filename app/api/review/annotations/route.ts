import { NextResponse } from "next/server";
import { readSavedAnnotations } from "@/lib/annotate/comments";
import { getPaperAnnotations, getSubmission, savePaperAnnotations } from "@/lib/db/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/review/annotations?submissionId=1 — the comments saved for a paper. */
export async function GET(request: Request) {
  const submissionId = Number(new URL(request.url).searchParams.get("submissionId"));
  if (!Number.isInteger(submissionId) || !getSubmission(submissionId)) {
    return NextResponse.json({ error: "Submission not found." }, { status: 404 });
  }
  const saved = getPaperAnnotations(submissionId);
  return NextResponse.json({ annotations: saved?.annotations ?? null, updatedAt: saved?.updatedAt ?? null });
}

/**
 * POST /api/review/annotations  Body: { submissionId, annotations }
 * Saves the teacher's edited comments over what was there. No AI call.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const { submissionId, annotations } = (body ?? {}) as { submissionId?: number; annotations?: unknown };
  const submission = typeof submissionId === "number" ? getSubmission(submissionId) : undefined;
  if (!submission) return NextResponse.json({ error: "Submission not found." }, { status: 404 });
  try {
    const clean = readSavedAnnotations(annotations, submission.page_count ?? 1);
    savePaperAnnotations(submission.id, clean);
    return NextResponse.json({ annotations: clean });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
