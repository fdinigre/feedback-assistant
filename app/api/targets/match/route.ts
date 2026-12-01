import { NextResponse } from "next/server";
import { countUnmatchedMistakes } from "@/lib/db/skill-targets";
import { matchMistakesBatch } from "@/lib/errors/match-targets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/targets/match — how many mistake notes still need matching to a target. */
export async function GET() {
  return NextResponse.json({ remaining: countUnmatchedMistakes() });
}

/** POST /api/targets/match — matches the next batch of notes. Call again until `remaining` is 0. */
export async function POST() {
  try {
    return NextResponse.json(await matchMistakesBatch());
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
