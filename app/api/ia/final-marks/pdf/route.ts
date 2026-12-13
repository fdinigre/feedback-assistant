import { buildIaFinalFiles, FINAL_PDF_LABEL, type FinalPdfKind } from "@/lib/ia/final-pdf";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/ia/final-marks/pdf?explorationId=1&which=teacher|moderator|notes
 *
 * One PDF of a marked final: the teacher's copy (annotated, with the comparison to
 * the draft, the follow-up and the math recheck), the moderator's annotated copy, or
 * the moderator notes (marks and a comment per criterion). Built on this computer
 * from the saved marks; nothing here goes to the AI.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const explorationId = Number(url.searchParams.get("explorationId"));
  const which = url.searchParams.get("which") as FinalPdfKind;
  if (!Number.isInteger(explorationId) || !(which in FINAL_PDF_LABEL)) {
    return new Response("explorationId and which=teacher|moderator|notes are required.", { status: 400 });
  }
  const built = buildIaFinalFiles(explorationId);
  if (!built) return new Response("No final marks to download yet.", { status: 404 });
  const bytes = built[which];
  if (!bytes) {
    return new Response("This final is a Word file, so it cannot be annotated. Upload it as a PDF, or use the moderator notes.", { status: 409 });
  }

  const name = `${built.student.name} - ${FINAL_PDF_LABEL[which]}.pdf`;
  const ascii = name.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
