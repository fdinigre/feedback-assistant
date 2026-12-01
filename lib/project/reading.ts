import "server-only";

import fs from "node:fs";
import path from "node:path";
import {
  getAssessment,
  getStudent,
  getSubmission,
  listSubmissionDocuments,
  listTaskDocuments,
  updateSubmission,
  upsertProjectReading,
  type SubmissionDocumentRow,
} from "@/lib/db/queries";
import type { ProjectComponent, ProjectReading, ProjectSection } from "@/lib/types";
import { extractPdfPageTexts } from "@/lib/assessment/extract-text";
import { resolveStoredPath } from "@/lib/assessment/file-paths";
import { removeRosterNames } from "@/lib/assessment/task-documents";
import { getForbiddenNames, nameRegex, scrubOutput } from "@/lib/pipeline/guards";
import { runClaudeJson } from "@/lib/pipeline/run";
import { pagesDir } from "@/lib/intake/paths";
import { htmlImageFiles } from "@/lib/intake/documents";
import { isProject } from "@/lib/assessment/course";

/** A page with less text than this has no text layer worth reading: a scan, or a picture. */
const NO_TEXT_LAYER_CHARS = 20;
/** Page images sent to the reader in one go; a project is a few pages, not a thesis. */
const MAX_PAGES_TO_LOOK_AT = 40;
/** Warnings this stage owns; a re-run clears them and writes its own. */
const WARNING_PREFIX = "Project:";

export type ReadResult = { submissionId: number; components: number; warnings: string[] };

type PageLook = { page: number; figures?: string[]; fragment?: boolean; text?: string };

/** Keys for HTML pictures start here, clear of any PDF page number. */
const HTML_IMAGE_KEY = 100000;

type LookTarget = {
  section: ProjectSection;
  image: string;
  /** A PDF page whose text layer was read; always true for a picture. */
  hasText: boolean;
  what: "pdf-page" | "picture";
};

/**
 * Reads a project submission the way it was handed in: the text of each file
 * exactly as typed (no transcription), with every roster name taken out, plus one
 * look at the PDF pages for what the text layer cannot carry — charts, figures,
 * a scanned page, and the strips a spreadsheet-to-PDF export leaves behind.
 *
 * Privacy as in transcription: a page whose text carries a roster name is never
 * sent as an image; file names are never sent.
 */
export async function readProject(submissionId: number): Promise<ReadResult> {
  const submission = getSubmission(submissionId);
  if (!submission) throw new Error(`read: submission ${submissionId} not found`);
  if (submission.status === "absent") throw new Error(`read: submission ${submissionId} is marked absent`);
  if (submission.student_id == null) throw new Error(`read: submission ${submissionId} has no student assigned`);
  const student = getStudent(submission.student_id);
  if (!student) throw new Error(`read: student ${submission.student_id} not found`);
  const assessment = getAssessment(submission.assessment_id);
  if (!assessment) throw new Error(`read: assessment ${submission.assessment_id} not found`);
  if (!isProject(assessment)) throw new Error(`read: assessment ${assessment.id} is not a project`);

  const forbiddenNames = getForbiddenNames(student.class_id);
  const docs = documentsOf(submission.id, submission.pdf_path, submission.page_count);
  if (docs.length === 0) throw new Error(`read: submission ${submission.id} has no files`);

  const notes: string[] = [];
  const components: ProjectComponent[] = [];
  // What the reader may look at, by key: a PDF page's number, or an HTML
  // picture's key from HTML_IMAGE_KEY up.
  const lookAt = new Map<number, LookTarget>();
  let htmlImageKey = HTML_IMAGE_KEY;

  docs.forEach((doc, i) => {
    const index = i + 1;
    if (doc.kind === "pdf") {
      const file = resolveStoredPath(doc.file_path);
      const first = doc.first_page ?? 1;
      const sections: ProjectSection[] = [];
      const pageTexts = file && fs.existsSync(file) ? safePageTexts(file) : [];
      const count = doc.page_count ?? pageTexts.length;
      for (let p = 0; p < count; p += 1) {
        const page = first + p;
        const raw = pageTexts[p] ?? "";
        const carriesName = forbiddenNames.some((n) => nameRegex(n, "i").test(raw));
        const text = removeRosterNames(scrubOutput(raw, forbiddenNames).text).text.trim();
        const section: ProjectSection = { label: `Document ${index}, page ${page}`, text, page };
        sections.push(section);
        const image = pageImage(submission.id, page);
        if (!image) continue;
        if (carriesName) {
          notes.push(`Page ${page} has a student name on it, so only its text was read — a chart on it is not described.`);
          continue;
        }
        lookAt.set(page, { section, image, hasText: raw.trim().length >= NO_TEXT_LAYER_CHARS, what: "pdf-page" });
      }
      components.push({ index, kind: "pdf", fileName: doc.original_name, sections });
      return;
    }
    if (doc.kind === "sheet") {
      // Stored as "Sheet: name\n…" blocks, one per sheet, names already taken out.
      const sections = doc.text
        .split(/\n\n(?=Sheet: )/)
        .filter((b) => b.trim())
        .map((block) => {
          const name = /^Sheet: (.*)$/m.exec(block)?.[1]?.trim() ?? "sheet";
          return { label: `Document ${index}, sheet "${name}"`, text: block.trim() };
        });
      components.push({ index, kind: "sheet", fileName: doc.original_name, sections });
      return;
    }
    if (doc.kind === "image") {
      // A screenshot or photo: one page of the submission, read and described.
      const page = doc.first_page ?? 0;
      const section: ProjectSection = { label: `Document ${index}, picture`, text: "", page };
      const image = pageImage(submission.id, page);
      if (image) lookAt.set(page, { section, image, hasText: true, what: "picture" });
      components.push({ index, kind: "image", fileName: doc.original_name, sections: [section] });
      return;
    }
    if (doc.kind === "html") {
      // A Toddle page: its text as paragraphs, then each kept picture as a section
      // of its own for the reader to describe. Pictures that looked like a profile
      // photo or an icon were never kept (lib/intake/documents.ts).
      const paragraphs = doc.text
        .split(/\n\s*\n/)
        .map((p) => p.trim())
        .filter(Boolean);
      const sections: ProjectSection[] = [
        {
          label: `Document ${index}, paragraphs 1-${paragraphs.length}`,
          text: paragraphs.map((p, n) => `¶${n + 1} ${p}`).join("\n"),
        },
      ];
      const file = resolveStoredPath(doc.file_path);
      for (const im of file ? htmlImageFiles(file) : []) {
        const section: ProjectSection = { label: `Document ${index}, image ${im.index}`, text: "" };
        sections.push(section);
        lookAt.set(htmlImageKey, { section, image: im.path, hasText: true, what: "picture" });
        htmlImageKey += 1;
      }
      components.push({ index, kind: "html", fileName: doc.original_name, sections });
      return;
    }
    // Word: paragraphs numbered so the grader can cite "¶ 12".
    const paragraphs = doc.text
      .split(/\n\s*\n/)
      .map((p) => p.replace(/\s+/g, " ").trim())
      .filter(Boolean);
    const text = paragraphs.map((p, n) => `¶${n + 1} ${p}`).join("\n");
    components.push({
      index,
      kind: "docx",
      fileName: doc.original_name,
      sections: [{ label: `Document ${index}, paragraphs 1-${paragraphs.length}`, text }],
    });
  });

  // One look at the pages and pictures, for figures and for pages with no text layer.
  if (lookAt.size > 0) {
    const keys = [...lookAt.keys()].sort((a, b) => a - b);
    const sent = keys.slice(0, MAX_PAGES_TO_LOOK_AT);
    if (keys.length > sent.length) {
      notes.push(`Only the first ${MAX_PAGES_TO_LOOK_AT} pages and pictures were looked at for figures; the rest were read as text only.`);
    }
    const looks = await lookAtPages(
      sent.map((key) => ({ key, ...lookAt.get(key)! })),
      forbiddenNames
    );
    for (const look of looks) {
      const target = lookAt.get(look.page);
      if (!target) continue;
      const { section } = target;
      if (look.fragment && target.what === "pdf-page") {
        section.fragment = true;
        section.figures = look.figures?.length ? [look.figures[0]] : undefined;
        continue;
      }
      if (look.figures?.length) section.figures = look.figures.map((f) => scrubOutput(String(f), forbiddenNames).text);
      if ((!target.hasText || target.what === "picture") && look.text && look.text.trim()) {
        section.text = scrubOutput(String(look.text), forbiddenNames).text.trim();
      }
    }
    for (const key of sent) {
      const { section, hasText, what } = lookAt.get(key)!;
      if (what === "pdf-page" && !hasText && !section.text && !section.fragment) {
        notes.push(`Page ${section.page} has no text and the reader found nothing on it.`);
      }
    }
  }

  const reading: ProjectReading = { components, notes };
  upsertProjectReading(submission.id, reading);

  // Warnings this stage owns, re-derived each run.
  const warnings = new Set((submission.warnings ?? []).filter((w) => !w.startsWith(WARNING_PREFIX)));
  const templateIsSpreadsheet = listTaskDocuments(assessment.id).some(
    (d) => d.kind === "template" && /\.(xlsx|xlsm|csv)$/i.test(d.file_path ?? "")
  );
  if (templateIsSpreadsheet && !docs.some((d) => d.kind === "sheet")) {
    warnings.add(
      `${WARNING_PREFIX} no spreadsheet file (.xlsx) among the files, so formulas can't be checked — only the numbers shown. If the student exported the sheet as a PDF, ask for the .xlsx.`
    );
  }
  const fragments = components.flatMap((c) => c.sections).filter((s) => s.fragment).length;
  if (fragments > 0) {
    warnings.add(`${WARNING_PREFIX} ${fragments} page${fragments === 1 ? "" : "s"} of the PDFs are export fragments (a strip of a chart, a blank page); the grader is told to ignore them.`);
  }
  const warningList = [...warnings];
  updateSubmission(submission.id, { status: "transcribed", warnings: warningList.length ? warningList : null });
  return { submissionId: submission.id, components: components.length, warnings: warningList };
}

/** The files of a submission. One uploaded on its own as a plain PDF has no document row: it is the one file. */
function documentsOf(submissionId: number, pdfPath: string | null, pageCount: number | null): SubmissionDocumentRow[] {
  const docs = listSubmissionDocuments(submissionId);
  if (docs.length > 0) return docs;
  if (!pdfPath) return [];
  return [
    {
      id: 0,
      submission_id: submissionId,
      original_name: path.basename(pdfPath),
      file_path: pdfPath,
      kind: "pdf",
      text: "",
      first_page: 1,
      page_count: pageCount ?? 0,
      created_at: "",
    },
  ];
}

function safePageTexts(file: string): string[] {
  try {
    return extractPdfPageTexts(file);
  } catch {
    return [];
  }
}

/** The page's image to send: the masked one where there is one. */
function pageImage(submissionId: number, page: number): string | null {
  const dir = pagesDir(submissionId);
  const masked = path.join(dir, `page-${page}-masked.png`);
  if (fs.existsSync(masked)) return masked;
  const plain = path.join(dir, `page-${page}.png`);
  return fs.existsSync(plain) ? plain : null;
}

async function lookAtPages(
  targets: ({ key: number } & LookTarget)[],
  forbiddenNames: string[]
): Promise<PageLook[]> {
  const list = targets
    .map(({ key, section, hasText, what }) => {
      if (what === "picture") {
        return `- [${key}] a picture the student handed in (${section.label}): describe it; if it is a screenshot of text or a table, return that text`;
      }
      return `- [${key}] ${section.label}: ${
        hasText ? `its text layer reads:\n${indent(section.text.slice(0, 1500))}` : "NO TEXT LAYER — read what is on it"
      }`;
    })
    .join("\n");
  const prompt = `You are looking at the pages of a project a student typed and handed in (a report, a memo,
slides, a spreadsheet printed to PDF, pictures from a web page). The text of each page has ALREADY been read
from the file, so do NOT transcribe text that is listed below. Your job is what the text layer cannot carry:

1. FIGURES: for each chart, graph, diagram, screenshot or picture, one description in square
   brackets of exactly what is shown — what is plotted, the axis titles and scales, the key, any labelled
   values — e.g. "line chart of three scenarios; key: A, B, C; x-axis 'Month' 1-12; y-axis unlabelled,
   0-40,000; line C ends at 33,972". Say what is missing when it is plainly missing (no axis titles, no key).
   Describe only what is there, never what it should show. A table whose text is listed is NOT a figure.
2. EXPORT FRAGMENTS (PDF pages only): a spreadsheet printed to PDF often leaves pages that carry nothing
   of the student's own — a blank page, a strip or tail of a chart continued from the page before, a
   thumbnail with its labels cut off. Mark such a page "fragment": true and give one short description. A
   page with any content of the student's (text, a complete table, a whole chart) is NOT a fragment.
3. NO TEXT LAYER, or a picture that is a screenshot of text or a table: return its content as "text" —
   exactly what is written on it, in reading order, tables as one line per row with " | " between columns.
   Never guess at an unreadable part: write "[?]" there.

Never include a person's name in anything you return.

THE ITEMS, each with its number in brackets (read each image with your Read tool, in this order):
${list}

Return ONLY strict JSON: an array with one object per item listed, each exactly
{ "page": <the item's number in brackets>, "figures": [ "<string>" ], "fragment": <true|false>, "text": "<string, only when asked for, else omit>" }
No prose, no code fences.`;
  const parsed = await runClaudeJson<PageLook[]>({
    purpose: "project-read-pages",
    prompt,
    imagePaths: targets.map((t) => t.image),
    forbiddenNames,
  });
  return Array.isArray(parsed) ? parsed.filter((p) => p && typeof p.page === "number") : [];
}

function indent(text: string): string {
  return text
    .split("\n")
    .map((l) => `    ${l}`)
    .join("\n");
}

/** Batch, one after the other, as transcription does. */
export async function readProjects(
  submissionIds: number[]
): Promise<{ results: ReadResult[]; errors: { submissionId: number; error: string }[] }> {
  const results: ReadResult[] = [];
  const errors: { submissionId: number; error: string }[] = [];
  for (const id of submissionIds) {
    try {
      results.push(await readProject(id));
    } catch (err) {
      errors.push({ submissionId: id, error: (err as Error).message });
    }
  }
  return { results, errors };
}
