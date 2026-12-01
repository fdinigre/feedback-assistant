import "server-only";

import * as mupdf from "mupdf";
import { listStudents } from "@/lib/db/queries";
import { runClaudeJson } from "@/lib/pipeline/run";
import { getSubject } from "@/lib/profiles/subjects";
import { buildGuidePrompt, normaliseGuide, pickCriteriaPages, type GuideContent, type GuidePage } from "./extract";

/** The text of each page of a PDF, read on this computer. */
export function guidePages(bytes: Uint8Array): GuidePage[] {
  const doc = mupdf.Document.openDocument(bytes, "application/pdf");
  const pages: GuidePage[] = [];
  for (let i = 0; i < doc.countPages(); i++) {
    pages.push({ page: i + 1, text: doc.loadPage(i).toStructuredText().asText() });
  }
  return pages;
}

/**
 * Reads the criteria and level descriptors out of a subject guide. Only the
 * pages that look like the criteria are sent, as text. A guide holds no student
 * work; the check on names here is for the wrong file being uploaded by mistake,
 * so it looks for students' full names only — a guide is full of ordinary words
 * that are also first names.
 */
export async function readSubjectGuide(input: {
  subject: string;
  bytes: Uint8Array;
}): Promise<{ content: GuideContent; problems: string[]; pagesRead: number[] }> {
  const subject = getSubject(input.subject);
  if (!subject) throw new Error("Choose the class's subject before uploading its guide.");
  const all = guidePages(input.bytes);
  if (all.every((p) => p.text.trim().length < 40)) {
    throw new Error("This PDF has no text to read (it looks like a scan). Upload the guide as the IB publishes it.");
  }
  const pages = pickCriteriaPages(all);
  if (pages.length === 0) {
    throw new Error("No assessment criteria were found in this PDF. Check that it is the subject guide.");
  }
  const fullNames = listStudents()
    .map((s) => s.name.trim())
    .filter((n) => n.split(/\s+/).length >= 2);
  const raw = await runClaudeJson<unknown>({
    purpose: "guide-read",
    prompt: buildGuidePrompt({ subjectLabel: subject.label, programme: subject.programme, pages }),
    forbiddenNames: fullNames,
  });
  const { content, problems } = normaliseGuide(raw);
  return { content, problems, pagesRead: pages.map((p) => p.page) };
}
