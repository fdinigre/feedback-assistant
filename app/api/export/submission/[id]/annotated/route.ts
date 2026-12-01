import { getAssessment, getSubmission } from "@/lib/db/queries";
import { buildSubmissionAnnotated } from "@/lib/export/annotated-export";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// One student's paper with the saved comments in the margin, as a PDF built on
// this computer. The whole class as a ZIP is at /api/export/assessment/[id]/annotated.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const submissionId = Number(id);
  const submission = Number.isInteger(submissionId) ? getSubmission(submissionId) : undefined;
  const assessment = submission ? getAssessment(submission.assessment_id) : undefined;
  if (!submission || !assessment) return new Response("Submission not found", { status: 404 });

  const paper = buildSubmissionAnnotated(assessment, submission);
  if (!paper) return new Response("No comments have been written for this paper yet.", { status: 404 });

  const name = `${paper.fileBase}.pdf`;
  const ascii = name.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "");
  return new Response(new Uint8Array(paper.bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
