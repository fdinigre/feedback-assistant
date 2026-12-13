import { NextResponse } from "next/server";
import { readQuestionFromPage, type PageRect } from "@/lib/pipeline/read-from-page";
import type { TranscriptQuestion } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/review/read-from-page
 * Body: { submissionId, questionId, page, rect?, current? }
 * Reads one question's answer from one page (or a box on it) and adds the lines to
 * that question, waiting for the teacher. Returns { added, content }.
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const { submissionId, questionId, page, rect, current } = (body ?? {}) as {
    submissionId?: number;
    questionId?: number;
    page?: number;
    rect?: PageRect | null;
    current?: TranscriptQuestion | null;
  };
  if (typeof submissionId !== "number" || typeof questionId !== "number" || typeof page !== "number") {
    return NextResponse.json({ error: "submissionId, questionId and page are required" }, { status: 400 });
  }
  try {
    return NextResponse.json(await readQuestionFromPage({ submissionId, questionId, page, rect, current }));
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
