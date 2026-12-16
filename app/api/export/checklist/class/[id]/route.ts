import { buildClassChecklists } from "@/lib/students/checklist-export";

// Every student's AI SL learning targets checklist for a class, in one zip.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const file = await buildClassChecklists(Number(id));
  if (!file) return new Response("No students in this class.", { status: 404 });
  return new Response(new Uint8Array(file.content), {
    status: 200,
    headers: {
      "Content-Type": "application/zip",
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(file.fileName)}`,
      "Cache-Control": "no-store",
    },
  });
}
