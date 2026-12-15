import { NextResponse } from "next/server";
import { isProject } from "@/lib/assessment/course";
import { getAssessment, getQuestion, getSubmission } from "@/lib/db/queries";
import { AlreadyRunningError, withPaperJob } from "@/lib/runs/registry";
import { gradeOneQuestion } from "@/lib/pipeline/grade";
import { gradeOneDpQuestion } from "@/lib/pipeline/grade-dp";
import { setupBlockFor } from "@/lib/pipeline/setup-gate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/pipeline/grade-question  Body: { submissionId: number, questionId: number }
 *
 * Marks one question of a paper again, after its reading was corrected, and
 * leaves every other question's mark alone. It counts as the paper's grading
 * step while it runs, so it cannot overlap a whole-paper marking.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { submissionId?: unknown; questionId?: unknown } | null;
  const submissionId = body?.submissionId;
  const questionId = body?.questionId;
  if (typeof submissionId !== "number" || typeof questionId !== "number") {
    return NextResponse.json({ error: "provide submissionId and questionId (numbers)" }, { status: 400 });
  }

  const submission = getSubmission(submissionId);
  if (!submission) return NextResponse.json({ error: "Submission not found" }, { status: 404 });
  const question = getQuestion(questionId);
  if (!question || question.assessment_id !== submission.assessment_id) {
    return NextResponse.json({ error: "This question is not on this paper's assessment." }, { status: 400 });
  }
  const assessment = getAssessment(submission.assessment_id);
  if (!assessment) return NextResponse.json({ error: "Assessment not found" }, { status: 404 });
  if (isProject(assessment)) {
    return NextResponse.json({ error: "A project is judged as a whole, not question by question." }, { status: 400 });
  }

  // Nothing is sent to the AI for an assessment whose setup is not finished.
  const block = setupBlockFor(submissionId);
  if (block) return NextResponse.json(block, { status: 409 });

  try {
    const result = await withPaperJob<unknown>(submissionId, assessment.id, "grade", () =>
      assessment.programme === "DP"
        ? gradeOneDpQuestion(submissionId, questionId)
        : gradeOneQuestion(submissionId, questionId)
    );
    return NextResponse.json(result);
  } catch (err) {
    if (err instanceof AlreadyRunningError) {
      return NextResponse.json({ error: err.message, alreadyRunning: true }, { status: 423 });
    }
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
