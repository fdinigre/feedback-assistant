import type { AnnotatedVersion } from "@/lib/ia/annotate-pdf";
import { buildIaFeedbackPdf, IA_PDF_LABEL } from "@/lib/ia/feedback-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/ia/draft-feedback/pdf?explorationId=1&version=teacher|student|student-visible|student-feedback
 *
 * The student's latest draft with the latest draft feedback drawn onto it, built
 * on this computer. Nothing here goes to the AI. A Word draft gets the summary
 * pages only, every comment listed with its location.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const explorationId = Number(url.searchParams.get("explorationId"));
  const version = url.searchParams.get("version") as AnnotatedVersion;
  if (!Number.isInteger(explorationId) || (version !== "teacher" && version !== "student" && version !== "student-visible" && version !== "student-feedback")) {
    return new Response("explorationId and version=teacher|student|student-visible|student-feedback are required.", { status: 400 });
  }
  const built = buildIaFeedbackPdf(explorationId, version);
  if (!built) {
    return new Response("No draft feedback to download yet.", { status: 404 });
  }

  const name = `${built.student.name} - IA draft feedback (${IA_PDF_LABEL[version]}).pdf`;
  const ascii = name.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "");
  return new Response(new Uint8Array(built.bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
