// Spreadsheet text for the grader: every sheet, cell by cell, with the formula
// behind any calculated cell, because in a spreadsheet task the formula is often
// the thing being assessed. No "server-only" import, like extract-text.ts.
import path from "node:path";
import fs from "node:fs";
import ExcelJS from "exceljs";
import JSZip from "jszip";

const MAX_ROWS_PER_SHEET = 300;
const MAX_COLS = 30;

function columnLetter(n: number): string {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

/** A cell's shown value as text: rich text joined, dates as YYYY-MM-DD, errors as their code. */
function plain(value: unknown): string {
  if (value == null) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    const v = value as Record<string, unknown>;
    if (Array.isArray(v.richText)) return (v.richText as { text: string }[]).map((r) => r.text).join("");
    if ("text" in v && typeof v.text === "string") return v.text; // hyperlink
    if ("error" in v) return String(v.error);
    if ("result" in v) return plain(v.result);
    return "";
  }
  return String(value);
}

function cellText(cell: ExcelJS.Cell): string {
  const v = cell.value as unknown;
  if (v && typeof v === "object" && !(v instanceof Date)) {
    const o = v as { formula?: string; sharedFormula?: string; result?: unknown };
    const formula = o.formula ?? (o.sharedFormula ? cell.formula : undefined);
    if (formula) {
      const result = plain(o.result);
      return `=${formula}${result !== "" ? ` (shows ${result})` : ""}`;
    }
  }
  return plain(v).replace(/\s+/g, " ").trim();
}

/**
 * Charts, pictures and shapes, taken out of an .xlsx in memory. The spreadsheet
 * reader fails on drawings saved in a form it doesn't expect (some apps write the
 * drawing XML without the usual "xdr:" prefix, and it reads "anchors" of nothing).
 * Only the cells matter to the grader, so a file it can't read whole is read
 * again without its drawings. The file on disk is not changed.
 */
async function withoutDrawings(filePath: string): Promise<Buffer> {
  const zip = await JSZip.loadAsync(fs.readFileSync(filePath));
  for (const name of Object.keys(zip.files)) {
    if (/^xl\/(drawings|charts|media)\//.test(name)) zip.remove(name);
  }
  for (const name of Object.keys(zip.files)) {
    const file = zip.file(name);
    if (!file) continue;
    if (/^xl\/worksheets\/sheet[^/]*\.xml$/.test(name)) {
      const xml = await file.async("string");
      zip.file(name, xml.replace(/<(?:\w+:)?(?:drawing|legacyDrawing)\b[^>]*\/>/g, ""));
    } else if (/^xl\/worksheets\/_rels\/.*\.rels$/.test(name)) {
      const xml = await file.async("string");
      zip.file(name, xml.replace(/<Relationship\b[^>]*Type="[^"]*\/(?:drawing|vmlDrawing)"[^>]*\/>/g, ""));
    } else if (name === "[Content_Types].xml") {
      const xml = await file.async("string");
      zip.file(name, xml.replace(/<Override\b[^>]*PartName="\/xl\/(?:drawings|charts)\/[^"]*"[^>]*\/>/g, ""));
    }
  }
  return zip.generateAsync({ type: "nodebuffer" });
}

/** Opens an .xlsx, falling back to reading it without charts and pictures. */
export async function loadXlsx(filePath: string): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.readFile(filePath);
    return workbook;
  } catch {
    const plain = new ExcelJS.Workbook();
    await plain.xlsx.load((await withoutDrawings(filePath)) as unknown as ArrayBuffer);
    return plain;
  }
}

/** One string per sheet: "Sheet: name", then one line per row that has anything in it. */
export async function extractXlsxSheets(filePath: string): Promise<string[]> {
  const workbook = await loadXlsx(filePath);
  const sheets: string[] = [];
  workbook.eachSheet((sheet) => {
    const lines: string[] = [`Sheet: ${sheet.name}`];
    let rows = 0;
    sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rows >= MAX_ROWS_PER_SHEET) return;
      const cells: string[] = [];
      row.eachCell({ includeEmpty: false }, (cell, col) => {
        if (col > MAX_COLS) return;
        const text = cellText(cell);
        if (text) cells.push(`${columnLetter(col)}${rowNumber}: ${text}`);
      });
      if (cells.length > 0) {
        lines.push(cells.join(" | "));
        rows += 1;
      }
    });
    if (rows >= MAX_ROWS_PER_SHEET) lines.push(`[… only the first ${MAX_ROWS_PER_SHEET} rows of this sheet are included]`);
    if (lines.length > 1) sheets.push(lines.join("\n"));
  });
  return sheets;
}

/** A spreadsheet (.xlsx, .xlsm or .csv) as text, one entry per sheet. */
export async function extractSpreadsheetText(filePath: string): Promise<string[]> {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".csv") return [`Sheet: ${path.basename(filePath)}\n${fs.readFileSync(filePath, "utf8").trim()}`];
  return extractXlsxSheets(filePath);
}

export const SPREADSHEET_EXTENSIONS = [".xlsx", ".xlsm", ".csv"];
