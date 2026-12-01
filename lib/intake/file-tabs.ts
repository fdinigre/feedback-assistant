import "server-only";

import fs from "node:fs";
import path from "node:path";
import { loadXlsx } from "@/lib/assessment/extract-spreadsheet";
import mammoth from "mammoth";
import { listSubmissionDocuments } from "@/lib/db/queries";
import { htmlForViewing, parseHtml } from "@/lib/intake/html";
import { resolveStoredPath } from "@/lib/assessment/file-paths";
import type { SubmissionRow } from "@/lib/types";

export type SheetCell = { v: string; f?: string } | null;
export type FileTab =
  | { key: string; label: string; kind: "pages"; pages: number[] }
  | { key: string; label: string; kind: "html"; html: string }
  | { key: string; label: string; kind: "sheet"; sheets: { name: string; rows: SheetCell[][] }[] };

const MAX_ROWS = 300;
const MAX_COLS = 30;

function shown(value: unknown): string {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (Array.isArray(v.richText)) return (v.richText as { text: string }[]).map((r) => r.text).join("");
    if (typeof v.text === "string") return v.text;
    if ("error" in v) return String(v.error);
    if ("result" in v) return shown(v.result);
    return "";
  }
  return String(value);
}

async function readSheets(file: string): Promise<{ name: string; rows: SheetCell[][] }[]> {
  if (path.extname(file).toLowerCase() === ".csv") {
    const rows = fs
      .readFileSync(file, "utf8")
      .split(/\r?\n/)
      .slice(0, MAX_ROWS)
      .map((line) => line.split(",").slice(0, MAX_COLS).map((v) => (v ? { v } : null)));
    return [{ name: path.basename(file), rows }];
  }
  const workbook = await loadXlsx(file);
  const out: { name: string; rows: SheetCell[][] }[] = [];
  workbook.eachSheet((sheet) => {
    const rowCount = Math.min(sheet.actualRowCount ? sheet.rowCount : 0, MAX_ROWS);
    const colCount = Math.min(sheet.columnCount, MAX_COLS);
    const rows: SheetCell[][] = [];
    for (let r = 1; r <= rowCount; r += 1) {
      const row: SheetCell[] = [];
      for (let c = 1; c <= colCount; c += 1) {
        const cell = sheet.getCell(r, c);
        const value = cell.value as unknown;
        const formula =
          value && typeof value === "object" && !(value instanceof Date) && ("formula" in value || "sharedFormula" in value)
            ? cell.formula
            : undefined;
        const v = shown(value);
        row.push(v || formula ? { v, ...(formula ? { f: `=${formula}` } : {}) } : null);
      }
      rows.push(row);
    }
    // Trailing empty rows add nothing.
    while (rows.length > 0 && rows[rows.length - 1].every((c) => c === null)) rows.pop();
    out.push({ name: sheet.name, rows });
  });
  return out;
}

/**
 * Everything a student handed in, one tab per file, for the review page: the
 * scanned paper's pages, each added PDF's pages, each Word file as formatted
 * text and each spreadsheet as a grid. Read here on the Mac; nothing is sent
 * anywhere. A file that can't be read gets no tab.
 */
export async function submissionFileTabs(submission: SubmissionRow): Promise<FileTab[]> {
  const docs = listSubmissionDocuments(submission.id);
  const tabs: FileTab[] = [];

  const docPages = new Set<number>();
  for (const d of docs) {
    if ((d.kind !== "pdf" && d.kind !== "image") || d.first_page == null || d.page_count == null) continue;
    for (let p = d.first_page; p < d.first_page + d.page_count; p += 1) docPages.add(p);
  }
  const ownPages = Array.from({ length: submission.page_count ?? 0 }, (_, i) => i + 1).filter((p) => !docPages.has(p));
  if (ownPages.length > 0) {
    tabs.push({ key: "paper", label: docs.length > 0 ? "Scanned paper" : "The paper", kind: "pages", pages: ownPages });
  }

  for (const d of docs) {
    const label = d.original_name;
    if (d.kind === "pdf" || d.kind === "image") {
      if (d.first_page == null || d.page_count == null) continue;
      tabs.push({
        key: `doc-${d.id}`,
        label,
        kind: "pages",
        pages: Array.from({ length: d.page_count }, (_, i) => d.first_page! + i),
      });
      continue;
    }
    const file = resolveStoredPath(d.file_path);
    if (!file || !fs.existsSync(file)) continue;
    try {
      if (d.kind === "docx") {
        const { value } = await mammoth.convertToHtml({ path: file });
        tabs.push({ key: `doc-${d.id}`, label, kind: "html", html: value });
      } else if (d.kind === "html") {
        // Rebuilt from what was read, never the page itself: it could carry scripts.
        tabs.push({ key: `doc-${d.id}`, label, kind: "html", html: htmlForViewing(parseHtml(fs.readFileSync(file, "utf8"))) });
      } else {
        tabs.push({ key: `doc-${d.id}`, label, kind: "sheet", sheets: await readSheets(file) });
      }
    } catch {
      // Unreadable now (moved, corrupted): its text was already read at upload.
    }
  }
  return tabs;
}
