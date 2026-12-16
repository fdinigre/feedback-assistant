import { buildStudentChecklist } from "@/lib/students/checklist-export";

// One student's AI SL learning targets checklist, filled in from marked work.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const file = await buildStudentChecklist(Number(id));
  if (!file) return new Response("Student not found", { status: 404 });
  return new Response(new Uint8Array(file.content), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      "Cache-Control": "no-store",
    },
  });
}
