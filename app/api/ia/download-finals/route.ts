import { getClass, getIaExplorationByStudent, getLatestIaDocument, getLatestIaOutput, listStudents } from "@/lib/db/queries";
import { buildIaFinalFiles, FINAL_PDF_LABEL } from "@/lib/ia/final-pdf";
import { safeFileBase } from "@/lib/render/report-file";
import { createZip, type ZipEntry } from "@/lib/export/zip";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/ia/download-finals?classId=1&approvedOnly=1
 *
 * One ZIP holding an "IA finals" folder with a subfolder per student: the final they
 * submitted, the teacher's copy, the moderator's annotated copy and the moderator
 * notes. Only students whose marks were made for the final that is uploaded now
 * (with approvedOnly, only approved marks). Built on this computer; nothing goes to the AI.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const classId = Number(url.searchParams.get("classId"));
  const approvedOnly = url.searchParams.get("approvedOnly") === "1";
  const cls = Number.isInteger(classId) ? getClass(classId) : undefined;
  if (!cls) return new Response("Class not found.", { status: 404 });

  const entries: ZipEntry[] = [];
  const used = new Set<string>();
  for (const student of listStudents(cls.id)) {
    const exploration = getIaExplorationByStudent(student.id);
    if (!exploration) continue;
    const final = getLatestIaDocument(exploration.id, "final");
    const marks = getLatestIaOutput(exploration.id, "final_marks");
    if (!final || !marks || marks.created_at < final.uploaded_at) continue;
    if (approvedOnly && marks.status !== "approved") continue;
    const built = buildIaFinalFiles(exploration.id);
    if (!built) continue;

    let base = safeFileBase(student.name);
    if (used.has(base.toLowerCase())) base = `${base} (${student.id})`;
    used.add(base.toLowerCase());
    const folder = `IA finals/${base}`;
    if (built.file) entries.push({ name: `${folder}/${base} - IA final${built.file.ext}`, content: built.file.bytes });
    entries.push({ name: `${folder}/${base} - ${FINAL_PDF_LABEL.teacher}.pdf`, content: built.teacher });
    if (built.moderator) entries.push({ name: `${folder}/${base} - ${FINAL_PDF_LABEL.moderator}.pdf`, content: built.moderator });
    entries.push({ name: `${folder}/${base} - ${FINAL_PDF_LABEL.notes}.pdf`, content: built.notes });
  }
  if (entries.length === 0) {
    return new Response(approvedOnly ? "No approved final marks in this class yet." : "No marked finals in this class yet.", { status: 404 });
  }

  const name = `IA finals - ${safeFileBase(cls.name)}.zip`;
  const ascii = name.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "");
  return new Response(new Uint8Array(createZip(entries)), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
