import { NextResponse } from "next/server";
import { getStudent, namesHidden } from "@/lib/db/queries";
import { draftFromSaved } from "@/lib/report-comments/draft";
import { firstNameOf } from "@/lib/render/names";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/report-comments/draft
 * Body: { classId: number, studentId: number, semester: "2026-27 S1" }
 * Drafts one student's semester comment from what is saved for them, saves it,
 * and returns it with the name in as the screen shows it: { comment, warnings }.
 *
 * A route rather than a server action so the whole-class page can write several
 * at once: the app's server actions run one after another.
 */
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }
  const studentId = Number(body.studentId);
  const classId = Number(body.classId);
  const semester = String(body.semester ?? "");
  const student = getStudent(studentId);
  if (!student || student.class_id !== classId) {
    return NextResponse.json({ error: "Student not found in this class." }, { status: 404 });
  }
  if (!/^\d{4}-\d{2} S[12]$/.test(semester)) return NextResponse.json({ error: "Unknown semester." }, { status: 400 });
  try {
    const draft = await draftFromSaved(studentId, semester);
    const shown = namesHidden() ? student.pseudonym : firstNameOf(student.name);
    return NextResponse.json({ comment: draft.text.split("{{NAME}}").join(shown), warnings: draft.warnings });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : String(err) }, { status: 500 });
  }
}
