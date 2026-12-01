import { NextResponse } from "next/server";
import { buildReviewPrompt } from "@/lib/review/prompt";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/targets/review-prompt
 * Body: { targetIds: string[], classId?: number, studentId?: number, questionsPerTarget?: number, extra?: string }
 * Returns { prompt, dropped } — a prompt to copy into Claude or Gemini; no AI call is made here.
 */
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const targetIds = Array.isArray(body.targetIds)
    ? body.targetIds.filter((x): x is string => typeof x === "string")
    : [];
  try {
    const result = buildReviewPrompt({
      targetIds,
      scope: {
        classId: typeof body.classId === "number" ? body.classId : null,
        studentId: typeof body.studentId === "number" ? body.studentId : null,
      },
      questionsPerTarget: typeof body.questionsPerTarget === "number" ? body.questionsPerTarget : undefined,
      extra: typeof body.extra === "string" ? body.extra.slice(0, 1000) : undefined,
    });
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
}
