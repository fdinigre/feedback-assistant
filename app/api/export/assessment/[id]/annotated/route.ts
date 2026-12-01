import { getAssessment, listSubmissions } from "@/lib/db/queries";
import { buildSubmissionAnnotated } from "@/lib/export/annotated-export";
import { createZip, type ZipEntry } from "@/lib/export/zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Every annotated paper of one assessment, one PDF per student, in a single ZIP.
// Only papers whose comments have been written are included.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const assessment = getAssessment(Number(id));
  if (!assessment) return new Response("Assessment not found", { status: 404 });

  const entries: ZipEntry[] = [];
  const used = new Set<string>();
  for (const submission of listSubmissions(assessment.id)) {
    if (submission.status === "absent") continue;
    const paper = buildSubmissionAnnotated(assessment, submission);
    if (!paper) continue;
    let base = paper.fileBase;
    if (used.has(base.toLowerCase())) base = `${base} (${submission.id})`;
    used.add(base.toLowerCase());
    entries.push({ name: `${base}.pdf`, content: paper.bytes });
  }
  if (entries.length === 0) {
    return new Response("No annotated papers yet — write the comments first.", { status: 404 });
  }
  const safeTitle = assessment.title.replace(/[^a-z0-9]+/gi, "-");
  return new Response(new Uint8Array(createZip(entries)), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${safeTitle}-annotated-papers.zip"`,
      "Cache-Control": "no-store",
    },
  });
}
