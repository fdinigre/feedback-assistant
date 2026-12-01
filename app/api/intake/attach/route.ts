import { NextResponse } from "next/server";
import { getAssessment, getStudent, getSubmission } from "@/lib/db/queries";
import { attachFilesToSubmission, createSubmissionFromFiles } from "@/lib/intake/documents";

/**
 * POST /api/intake/attach
 * multipart/form-data: { submissionId: string; files: File[] }
 *                   or { assessmentId: string; studentId: string; files: File[] }
 * Adds files (PDF, Word, spreadsheet) to one student's submission, or starts one
 * for a student who has none yet, then returns to the submissions page with the
 * outcome, like the batch upload.
 */
export async function POST(request: Request) {
  const formData = await request.formData();
  const files = await readFiles(formData);

  const submissionId = Number(formData.get("submissionId"));
  if (!formData.get("submissionId")) {
    const assessment = getAssessment(Number(formData.get("assessmentId")));
    const student = getStudent(Number(formData.get("studentId")));
    if (!assessment || !student) return NextResponse.json({ error: "Assessment or student not found." }, { status: 404 });
    const created = await createSubmissionFromFiles(assessment.id, student.id, files);
    const back = new URL(`/assessments/${assessment.id}/submissions`, request.url);
    back.searchParams.set("uploaded", String(created.added.length));
    if (created.failed.length > 0) back.searchParams.set("failed", JSON.stringify(created.failed));
    if (created.submission) back.hash = `submission-${created.submission.id}`;
    return NextResponse.redirect(back, 303);
  }

  const submission = Number.isInteger(submissionId) ? getSubmission(submissionId) : undefined;
  if (!submission) return NextResponse.json({ error: "Submission not found." }, { status: 404 });
  const result = await attachFilesToSubmission(submission.id, files);

  const redirectUrl = new URL(`/assessments/${submission.assessment_id}/submissions`, request.url);
  redirectUrl.searchParams.set("uploaded", String(result.added.length));
  if (result.failed.length > 0) {
    redirectUrl.searchParams.set("failed", JSON.stringify(result.failed));
    // The page jumps to this row, so the reason is shown there, not only at the top.
    redirectUrl.searchParams.set("failedFor", String(submission.id));
  }
  redirectUrl.hash = `submission-${submission.id}`;
  return NextResponse.redirect(redirectUrl, 303);
}

async function readFiles(formData: FormData) {
  return Promise.all(
    formData
      .getAll("files")
      .filter((f): f is File => f instanceof File && f.size > 0)
      .map(async (f) => ({ name: f.name, bytes: Buffer.from(await f.arrayBuffer()) }))
  );
}
