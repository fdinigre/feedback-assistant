// How a project reading is laid out for the grading prompts and for the teacher.
// No "server-only": the review page renders the same text in the browser.
import type { ProjectComponent, ProjectReading, ProjectSection } from "@/lib/types";

/** Beyond this the reading is cut, with a note. A Banking bundle is ~60k. */
export const MAX_READING_CHARS = 150000;

export const COMPONENT_KIND_LABEL: Record<ProjectComponent["kind"], string> = {
  pdf: "PDF",
  docx: "Word document",
  sheet: "spreadsheet",
  html: "web page",
  image: "picture",
};

/** "Document 2" — what the grader calls a file. File names are never sent: students name files after themselves. */
export function componentTitle(c: ProjectComponent): string {
  return `Document ${c.index} (${COMPONENT_KIND_LABEL[c.kind]}${
    c.kind === "pdf" ? `, ${c.sections.length} page${c.sections.length === 1 ? "" : "s"}` : ""
  })`;
}

function renderSection(s: ProjectSection): string {
  if (s.fragment) {
    return `--- ${s.label} ---\n[export fragment: ${s.figures?.[0] ?? "nothing of the student's on this page"} — not the student's doing; ignore it]`;
  }
  const figures = (s.figures ?? []).map((f) => `[figure: ${f}]`).join("\n");
  const body = [s.text.trim(), figures].filter(Boolean).join("\n");
  return `--- ${s.label} ---\n${body || "(nothing readable on this page)"}`;
}

/** The whole reading as the grader sees it, document by document. */
export function renderReading(reading: ProjectReading): string {
  const blocks = reading.components.map(
    (c) => `=== ${componentTitle(c)} ===\n${c.sections.map(renderSection).join("\n\n")}\n=== END OF Document ${c.index} ===`
  );
  let out = blocks.join("\n\n");
  if (out.length > MAX_READING_CHARS) {
    out = `${out.slice(0, MAX_READING_CHARS)}\n[… the rest of the work is not included: it is longer than the reader takes]`;
  }
  return out;
}

/** The written documents only (memo, report, investigation): what the spreadsheet audit traces numbers from. */
export function writtenText(reading: ProjectReading): string {
  return reading.components
    .filter((c) => c.kind !== "sheet")
    .flatMap((c) => c.sections.filter((s) => !s.fragment).map((s) => s.text))
    .join("\n");
}
