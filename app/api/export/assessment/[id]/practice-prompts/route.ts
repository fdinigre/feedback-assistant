import { getAssessment } from "@/lib/db/queries";
import { buildPracticePromptsDocument } from "@/lib/export/toddle-doc";

// Every student's "Ask AI for practice" prompt, in one document.
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const assessmentId = Number(id);
  const assessment = getAssessment(assessmentId);
  if (!assessment) {
    return new Response("Assessment not found", { status: 404 });
  }

  const doc = buildPracticePromptsDocument(assessment);
  if (doc.studentCount === 0) {
    return new Response(
      "No practice prompts yet. They are written with the reports, for classes that have the practice prompt switched on.",
      { status: 404 }
    );
  }

  const safeTitle = assessment.title.replace(/[^a-z0-9]+/gi, "-");
  return new Response(doc.html, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Disposition": `attachment; filename="${safeTitle}-practice-prompts.html"`,
      "Cache-Control": "no-store",
    },
  });
}
