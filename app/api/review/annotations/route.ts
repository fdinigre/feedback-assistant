import { NextResponse } from "next/server";
import { readSavedAnnotations } from "@/lib/annotate/comments";
import { readSavedSummary, summaryView } from "@/lib/annotate/summary";
import { strandRowsFor } from "@/lib/annotate/summary-data";
import { getPaperAnnotations, getSubmission, savePaperAnnotations } from "@/lib/db/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/review/annotations?submissionId=1 — the comments saved for a paper. */
export async function GET(request: Request) {
  const submissionId = Number(new URL(request.url).searchParams.get("submissionId"));
  const submission = Number.isInteger(submissionId) ? getSubmission(submissionId) : undefined;
  if (!submission) {
    return NextResponse.json({ error: "Submission not found." }, { status: 404 });
  }
  const saved = getPaperAnnotations(submissionId);
  return NextResponse.json({
    annotations: saved?.annotations ?? null,
    summary: saved?.summary ? summaryView(strandRowsFor(submission.assessment_id, submission.id), saved.summary) : null,
    updatedAt: saved?.updatedAt ?? null,
  });
}

/**
 * POST /api/review/annotations  Body: { submissionId, annotations, summary? }
 * Saves the teacher's edited comments over what was there, and the end summary
 * when the paper has one ({ whys, comment }). No AI call.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const { submissionId, annotations, summary } = (body ?? {}) as {
    submissionId?: number;
    annotations?: unknown;
    summary?: unknown;
  };
  const submission = typeof submissionId === "number" ? getSubmission(submissionId) : undefined;
  if (!submission) return NextResponse.json({ error: "Submission not found." }, { status: 404 });
  try {
    const clean = readSavedAnnotations(annotations, submission.page_count ?? 1);
    // A summary is only ever edited here, never begun or removed: that is the AI call's job.
    const had = getPaperAnnotations(submission.id)?.summary ?? null;
    savePaperAnnotations(submission.id, clean, had && summary ? readSavedSummary(summary) : undefined);
    return NextResponse.json({ annotations: clean });
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
