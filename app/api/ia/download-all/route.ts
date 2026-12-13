import fs from "node:fs";
import path from "node:path";
import { getClass, getIaExplorationByStudent, getLatestIaDocument, getLatestIaOutput, listStudents } from "@/lib/db/queries";
import { buildIaFeedbackPdf, IA_PDF_LABEL } from "@/lib/ia/feedback-pdf";
import { safeFileBase } from "@/lib/render/report-file";
import { createZip, type ZipEntry } from "@/lib/export/zip";
import type { IaDraftFeedback } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/ia/download-all?classId=1&annotated=student|student-visible&approvedOnly=1
 *
 * One ZIP holding an "IA" folder with a subfolder per student: the draft they
 * submitted, their annotated draft, and their written-feedback page. Only students
 * whose feedback was written for their latest draft are included (with approvedOnly,
 * only those whose feedback is approved). Built on this computer; nothing goes to the AI.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const classId = Number(url.searchParams.get("classId"));
  const annotated = url.searchParams.get("annotated") === "student-visible" ? "student-visible" : "student";
  const approvedOnly = url.searchParams.get("approvedOnly") === "1";
  const cls = Number.isInteger(classId) ? getClass(classId) : undefined;
  if (!cls) return new Response("Class not found.", { status: 404 });

  const entries: ZipEntry[] = [];
  const used = new Set<string>();
  for (const student of listStudents(cls.id)) {
    const exploration = getIaExplorationByStudent(student.id);
    if (!exploration) continue;
    const draft = getLatestIaDocument(exploration.id, "draft");
    const output = getLatestIaOutput(exploration.id, "draft_feedback");
    const content = output?.content as IaDraftFeedback | undefined;
    // Feedback with levels, written for the draft that is uploaded now.
    if (!draft || !output || (content?.criteria?.length ?? 0) === 0 || output.created_at < draft.uploaded_at) continue;
    if (approvedOnly && output.status !== "approved") continue;

    let base = safeFileBase(student.name);
    if (used.has(base.toLowerCase())) base = `${base} (${student.id})`;
    used.add(base.toLowerCase());
    const folder = `IA/${base}`;

    if (draft.file_path && fs.existsSync(draft.file_path)) {
      const ext = path.extname(draft.original_name ?? "") || path.extname(draft.file_path);
      entries.push({ name: `${folder}/${base} - IA draft${ext.toLowerCase()}`, content: fs.readFileSync(draft.file_path) });
    }
    const paper = buildIaFeedbackPdf(exploration.id, annotated);
    if (paper) entries.push({ name: `${folder}/${base} - ${IA_PDF_LABEL[annotated]}.pdf`, content: paper.bytes });
    const page = buildIaFeedbackPdf(exploration.id, "student-feedback");
    if (page) entries.push({ name: `${folder}/${base} - ${IA_PDF_LABEL["student-feedback"]}.pdf`, content: page.bytes });
  }
  if (entries.length === 0) {
    return new Response(
      approvedOnly ? "No approved IA feedback in this class yet." : "No IA feedback for the latest drafts in this class yet.",
      { status: 404 },
    );
  }

  const name = `IA - ${safeFileBase(cls.name)}.zip`;
  const ascii = name.replace(/[^\x20-\x7E]/g, "_").replace(/"/g, "");
  return new Response(new Uint8Array(createZip(entries)), {
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      "Cache-Control": "no-store",
    },
  });
}
