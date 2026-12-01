import "server-only";

import fs from "node:fs";
import path from "node:path";
import { applyNameMask, rasterizePdf } from "@/lib/pdf";
import {
  getAssessment,
  getSubmission,
  insertSubmission,
  insertSubmissionDocument,
  listSubmissionDocuments,
  updateSubmission,
  deleteSubmission,
  type SubmissionDocumentRow,
} from "@/lib/db/queries";
import { extractDocxText } from "@/lib/assessment/extract-text";
import { extractSpreadsheetText, SPREADSHEET_EXTENSIONS } from "@/lib/assessment/extract-spreadsheet";
import { removeRosterNames } from "@/lib/assessment/task-documents";
import { pagesDir, uniqueFilePath, uploadsDir } from "@/lib/intake/paths";
import { linkOnlyMessage, parseHtml } from "@/lib/intake/html";
import sharp from "sharp";
import type { StudentRow, SubmissionRow } from "@/lib/types";

/** Pictures a student can hand in: a screenshot, a photo of a GDC screen. */
export const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".gif"];

/** File types a student's project can come in. HTML: a page downloaded from Toddle. */
export const SUBMISSION_FILE_EXTENSIONS = [".pdf", ".docx", ".html", ".htm", ...SPREADSHEET_EXTENSIONS, ...IMAGE_EXTENSIONS];

/** What the upload says when a file is none of them. */
export const SUBMISSION_FILE_TYPES_MESSAGE =
  "Only PDF, Word (.docx), web page (.html, from Toddle), spreadsheet (.xlsx, .csv) or picture (.png, .jpg) files.";

/** Where the pictures embedded in an HTML submission are kept, beside the file. */
export function htmlImagesDir(filePath: string): string {
  return `${filePath}.images`;
}

/** The kept pictures of an HTML submission, in page order: [index, path]. */
export function htmlImageFiles(filePath: string): { index: number; path: string }[] {
  const dir = htmlImagesDir(filePath);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .map((name) => ({ name, m: /^image-(\d+)\.[a-z]+$/.exec(name) }))
    .filter((x): x is { name: string; m: RegExpExecArray } => x.m !== null)
    .map((x) => ({ index: Number(x.m[1]), path: path.join(dir, x.name) }))
    .sort((a, b) => a.index - b.index);
}

export function isSubmissionFile(name: string): boolean {
  return SUBMISSION_FILE_EXTENSIONS.includes(path.extname(name).toLowerCase());
}

export type IncomingFile = { name: string; bytes: Buffer };

/**
 * Adds files to a student's submission. A PDF's pages are rasterized after the
 * pages already there, so the grader reads them as more of the same paper (the
 * name mask is applied when they become the first pages). A Word file or a
 * spreadsheet is read as text, with every roster name taken out before it is
 * stored. Returns one line per file for the teacher.
 */
export async function attachFilesToSubmission(
  submissionId: number,
  files: IncomingFile[]
): Promise<{ added: string[]; failed: { filename: string; error: string }[] }> {
  const added: string[] = [];
  const failed: { filename: string; error: string }[] = [];
  for (const file of files) {
    const submission = getSubmission(submissionId);
    if (!submission) {
      failed.push({ filename: file.name, error: "The submission no longer exists." });
      continue;
    }
    if (!isSubmissionFile(file.name)) {
      failed.push({ filename: file.name, error: SUBMISSION_FILE_TYPES_MESSAGE });
      continue;
    }
    const saved = uniqueFilePath(uploadsDir(submission.assessment_id), file.name);
    try {
      fs.writeFileSync(saved, file.bytes);
      await attachOne(submission, file.name, saved);
      added.push(file.name);
    } catch (err) {
      fs.rmSync(saved, { force: true });
      failed.push({ filename: file.name, error: (err as Error).message });
    }
  }
  return { added, failed };
}

async function attachOne(submission: SubmissionRow, originalName: string, saved: string): Promise<SubmissionDocumentRow> {
  const ext = path.extname(originalName).toLowerCase();

  if (ext === ".pdf") {
    const dir = pagesDir(submission.id);
    const offset = submission.page_count ?? 0;
    const tmp = path.join(dir, `incoming-${Date.now()}`);
    const pngs = await rasterizePdf(saved, tmp);
    if (pngs.length === 0) throw new Error("The PDF has no pages.");
    pngs.forEach((png, i) => fs.renameSync(png, path.join(dir, `page-${offset + i + 1}.png`)));
    fs.rmSync(tmp, { recursive: true, force: true });

    // Pages that become the paper's first pages get the assessment's name mask.
    const assessment = getAssessment(submission.assessment_id);
    for (const mask of assessment?.name_masks ?? []) {
      if (mask.page <= offset || mask.page > offset + pngs.length) continue;
      await applyNameMask(path.join(dir, `page-${mask.page}.png`), mask, path.join(dir, `page-${mask.page}-masked.png`));
    }
    updateSubmission(submission.id, { page_count: offset + pngs.length });
    return insertSubmissionDocument({
      submission_id: submission.id,
      original_name: originalName,
      file_path: saved,
      kind: "pdf",
      text: "",
      first_page: offset + 1,
      page_count: pngs.length,
    });
  }

  if (ext === ".html" || ext === ".htm") return attachHtml(submission, originalName, saved);
  if (IMAGE_EXTENSIONS.includes(ext)) return attachImage(submission, originalName, saved);

  const raw = ext === ".docx" ? await extractDocxText(saved) : (await extractSpreadsheetText(saved)).join("\n\n");
  if (!raw.trim()) throw new Error("Nothing could be read from it.");
  return insertSubmissionDocument({
    submission_id: submission.id,
    original_name: originalName,
    file_path: saved,
    kind: ext === ".docx" ? "docx" : "sheet",
    text: removeRosterNames(raw).text,
  });
}

/**
 * A picture the student handed in (a screenshot, a photo of a calculator screen)
 * becomes one more page of the submission, after the pages already there, so it is
 * seen beside the rest and read in the same look as the PDF pages. Turned upright
 * and saved as PNG. A picture can't be checked for names: the upload says so.
 */
async function attachImage(submission: SubmissionRow, originalName: string, saved: string): Promise<SubmissionDocumentRow> {
  const dir = pagesDir(submission.id);
  fs.mkdirSync(dir, { recursive: true });
  const page = (submission.page_count ?? 0) + 1;
  try {
    await sharp(saved).rotate().png().toFile(path.join(dir, `page-${page}.png`));
  } catch {
    throw new Error("The picture could not be opened — save it as .png or .jpg and try again.");
  }
  updateSubmission(submission.id, { page_count: page });
  return insertSubmissionDocument({
    submission_id: submission.id,
    original_name: originalName,
    file_path: saved,
    kind: "image",
    text: "",
    first_page: page,
    page_count: 1,
  });
}

/** Square-ish and small: a profile photo or an icon, whatever the page calls it. */
async function looksLikeAvatar(data: Buffer): Promise<boolean> {
  try {
    const { width = 0, height = 0 } = await sharp(data).metadata();
    if (width === 0 || height === 0) return false;
    const ratio = width / height;
    return Math.max(width, height) <= 240 && ratio > 0.75 && ratio < 1.33;
  } catch {
    return false;
  }
}

/**
 * A page downloaded from Toddle: its text with every roster name taken out, and
 * the pictures embedded in it kept beside the file — except ones that look like
 * a profile photo, a logo or an icon, which are left out entirely. Pictures the
 * page only links to online are not fetched.
 */
async function attachHtml(submission: SubmissionRow, originalName: string, saved: string): Promise<SubmissionDocumentRow> {
  const parsed = parseHtml(fs.readFileSync(saved, "utf8"));
  if (parsed.redirectUrl && parsed.text.trim().length < 40 && parsed.images.length === 0) {
    throw new Error(linkOnlyMessage(parsed.redirectUrl));
  }
  const kept: typeof parsed.images = [];
  for (const image of parsed.images) {
    if (!image.decorative && !(await looksLikeAvatar(image.data))) kept.push(image);
  }
  const keptIndexes = new Set(kept.map((i) => i.index));
  // Left-out pictures leave no number behind; kept ones keep theirs.
  const text = parsed.text.replace(/\[image (\d+)\]/g, (m, n: string) => (keptIndexes.has(Number(n)) ? m : "[picture left out]"));
  const clean = removeRosterNames(text).text;
  if (!clean.trim() && kept.length === 0) throw new Error("Nothing could be read from it.");
  const dir = htmlImagesDir(saved);
  fs.rmSync(dir, { recursive: true, force: true });
  if (kept.length > 0) {
    fs.mkdirSync(dir, { recursive: true });
    for (const image of kept) fs.writeFileSync(path.join(dir, `image-${image.index}.${image.ext}`), image.data);
  }
  const note =
    parsed.linkedImages > 0
      ? `\n\n[${parsed.linkedImages} picture${parsed.linkedImages === 1 ? "" : "s"} on this page link to Toddle online and were not included]`
      : "";
  return insertSubmissionDocument({
    submission_id: submission.id,
    original_name: originalName,
    file_path: saved,
    kind: "html",
    text: clean + note,
  });
}

/**
 * A submission for a student who has none yet, from their files. With no PDF
 * among them the submission has no page images, only the documents' text.
 */
export async function createSubmissionFromFiles(
  assessmentId: number,
  studentId: number,
  files: IncomingFile[]
): Promise<{ submission: SubmissionRow | null; added: string[]; failed: { filename: string; error: string }[] }> {
  const usable = files.filter((f) => isSubmissionFile(f.name));
  if (usable.length === 0) {
    return {
      submission: null,
      added: [],
      failed: files.map((f) => ({ filename: f.name, error: SUBMISSION_FILE_TYPES_MESSAGE })),
    };
  }
  // pdf_path names the submission's first file, so the page lists it like any
  // paper; it is filled in once that file is saved.
  const submission = insertSubmission({
    assessment_id: assessmentId,
    student_id: studentId,
    pdf_path: "",
    page_count: 0,
    status: "assigned",
  });
  const result = await attachFilesToSubmission(submission.id, usable);
  const docs = listSubmissionDocuments(submission.id);
  if (docs.length === 0) {
    deleteSubmission(submission.id);
    return { submission: null, ...result };
  }
  updateSubmission(submission.id, { pdf_path: docs[0].file_path });
  return { submission: getSubmission(submission.id) ?? submission, ...result };
}

function words(text: string): string[] {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/**
 * The student a file belongs to, from the name in its file name ("Tavi Brenlow -
 * report.docx", "mutlu_cinar_budget.xlsx"): every part of the student's name
 * must appear as a word. When two students would match, the one with more of
 * their name in the file wins; a tie matches nobody, so it is never guessed.
 */
export function studentForFileName(fileName: string, students: StudentRow[]): StudentRow | null {
  const inName = new Set(words(path.basename(fileName, path.extname(fileName))));
  let best: { student: StudentRow; score: number } | null = null;
  let tie = false;
  for (const student of students) {
    const parts = words(student.name).filter((w) => w.length > 1);
    if (parts.length === 0 || !parts.every((p) => inName.has(p))) continue;
    const score = parts.length;
    if (!best || score > best.score) {
      best = { student, score };
      tie = false;
    } else if (score === best.score) {
      tie = true;
    }
  }
  return best && !tie ? best.student : null;
}
