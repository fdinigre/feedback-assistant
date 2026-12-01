import { NextResponse } from "next/server";
import { updateIaExplorationTeacherMarking } from "@/lib/db/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** POST /api/ia/calibration/save  Body: { explorationId: number; teacherMarking: string } */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { explorationId?: number; teacherMarking?: string } | null;
  if (!body || typeof body.explorationId !== "number" || typeof body.teacherMarking !== "string") {
    return NextResponse.json({ error: "explorationId (number) and teacherMarking (string) are required." }, { status: 400 });
  }
  const row = updateIaExplorationTeacherMarking(body.explorationId, body.teacherMarking.trim() || null);
  if (!row) return NextResponse.json({ error: "Exploration not found." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
