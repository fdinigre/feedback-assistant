// The mechanical checks on a project's spreadsheets — the peer-audit items the
// course sets, done by the app rather than by the grader: is every calculated
// cell a live formula, does the student's sheet keep the Teacher Key's formulas
// live, does every number the memo quotes come from a cell. No AI, no answer
// key — a project has none, since every student's numbers are their own.
// No "server-only": the checks run on this in their own process.
import ExcelJS from "exceljs";
import { loadXlsx } from "@/lib/assessment/extract-spreadsheet";
import type { SpreadsheetAudit, SpreadsheetAuditItem } from "@/lib/types";

const MAX_ITEMS = 40;
const MAX_UNTRACED = 15;
/** Rows/columns past these are not audited; a 360-row schedule still fits. */
const MAX_ROWS = 400;
const MAX_COLS = 40;

type CellKind = "formula" | "number" | "text" | "error" | "empty";
type CellInfo = { kind: CellKind; formula?: string; number?: number; text?: string };

type SheetGrid = { name: string; cells: Map<string, CellInfo>; headerTexts: Set<string> };

function columnLetter(n: number): string {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

function classify(cell: ExcelJS.Cell): CellInfo {
  const v = cell.value as unknown;
  if (v == null || v === "") return { kind: "empty" };
  if (v instanceof Date) return { kind: "text", text: v.toISOString().slice(0, 10) };
  if (typeof v === "number") return { kind: "number", number: v };
  if (typeof v === "boolean") return { kind: "text", text: String(v) };
  if (typeof v === "string") {
    const n = Number(v.replace(/,/g, ""));
    return v.trim() !== "" && Number.isFinite(n) ? { kind: "number", number: n } : { kind: "text", text: v };
  }
  const o = v as { formula?: string; sharedFormula?: string; result?: unknown; error?: string; richText?: { text: string }[]; text?: string };
  if (o.formula || o.sharedFormula) {
    const formula = o.formula ?? cell.formula ?? "";
    const result = o.result;
    const number = typeof result === "number" ? result : undefined;
    return { kind: "formula", formula, number };
  }
  if ("error" in o) return { kind: "error", text: String(o.error) };
  if (Array.isArray(o.richText)) return { kind: "text", text: o.richText.map((r) => r.text).join("") };
  if (typeof o.text === "string") return { kind: "text", text: o.text };
  return { kind: "empty" };
}

function gridOf(sheet: ExcelJS.Worksheet): SheetGrid {
  const cells = new Map<string, CellInfo>();
  const headerTexts = new Set<string>();
  sheet.eachRow({ includeEmpty: false }, (row, r) => {
    if (r > MAX_ROWS) return;
    row.eachCell({ includeEmpty: false }, (cell, c) => {
      if (c > MAX_COLS) return;
      const info = classify(cell);
      if (info.kind === "empty") return;
      cells.set(`${columnLetter(c)}${r}`, info);
      if (info.kind === "text" && r <= 15 && info.text) headerTexts.add(info.text.trim().toLowerCase());
    });
  });
  return { name: sheet.name, cells, headerTexts };
}

async function gridsOf(file: string): Promise<SheetGrid[]> {
  const workbook = await loadXlsx(file);
  const grids: SheetGrid[] = [];
  workbook.eachSheet((sheet) => grids.push(gridOf(sheet)));
  return grids;
}

function normalizeFormula(f: string): string {
  return f.replace(/\$/g, "").replace(/\s+/g, "").toUpperCase();
}

function split(ref: string): { col: string; row: number } {
  const m = /^([A-Z]+)(\d+)$/.exec(ref)!;
  return { col: m[1], row: Number(m[2]) };
}

/**
 * Constants sitting where the column is otherwise live: between the first and
 * last formula of a column with at least two formulas, a typed number is a
 * hard-coded cell. That is what "live formulas, not hard-coded values" means
 * in a schedule, template or not.
 */
export function hardCodedInColumns(grid: SheetGrid): SpreadsheetAuditItem[] {
  const byCol = new Map<string, { formulaRows: number[]; numberRows: number[] }>();
  for (const [ref, info] of grid.cells) {
    const { col, row } = split(ref);
    const entry = byCol.get(col) ?? { formulaRows: [], numberRows: [] };
    if (info.kind === "formula") entry.formulaRows.push(row);
    else if (info.kind === "number") entry.numberRows.push(row);
    byCol.set(col, entry);
  }
  const items: SpreadsheetAuditItem[] = [];
  for (const [col, { formulaRows, numberRows }] of byCol) {
    if (formulaRows.length < 2) continue;
    const lo = Math.min(...formulaRows);
    const hi = Math.max(...formulaRows);
    for (const row of numberRows) {
      if (row <= lo || row >= hi) continue;
      const info = grid.cells.get(`${col}${row}`)!;
      items.push({
        sheet: grid.name,
        cell: `${col}${row}`,
        kind: "hard-coded",
        detail: `a typed number (${info.number}) in a column that is otherwise formulas (rows ${lo}-${hi})`,
      });
    }
  }
  return items;
}

/** The key sheet whose headings a student sheet shares, if any does well enough. */
function matchKeySheet(student: SheetGrid, keys: SheetGrid[]): SheetGrid | null {
  let best: { grid: SheetGrid; overlap: number } | null = null;
  for (const key of keys) {
    let overlap = 0;
    for (const t of student.headerTexts) if (key.headerTexts.has(t)) overlap += 1;
    if (overlap >= 3 && (!best || overlap > best.overlap)) best = { grid: key, overlap };
  }
  return best?.grid ?? null;
}

/** Where the key has a formula and the student typed a number, or a different formula. */
export function againstKey(student: SheetGrid, key: SheetGrid): SpreadsheetAuditItem[] {
  const items: SpreadsheetAuditItem[] = [];
  for (const [ref, keyInfo] of key.cells) {
    if (keyInfo.kind !== "formula") continue;
    const mine = student.cells.get(ref);
    if (!mine) continue;
    if (mine.kind === "number") {
      items.push({
        sheet: student.name,
        cell: ref,
        kind: "hard-coded",
        detail: `a typed number (${mine.number}) where the Teacher Key has a formula (=${keyInfo.formula})`,
      });
    } else if (mine.kind === "formula" && normalizeFormula(mine.formula ?? "") !== normalizeFormula(keyInfo.formula ?? "")) {
      items.push({
        sheet: student.name,
        cell: ref,
        kind: "differs-from-key",
        detail: `=${mine.formula} where the Teacher Key has =${keyInfo.formula} (a different route can still be right)`,
      });
    }
  }
  return items;
}

/** Every number a sheet shows, rounded, for tracing the memo's figures. */
function shownNumbers(grids: SheetGrid[]): Set<number> {
  const out = new Set<number>();
  for (const g of grids) {
    for (const info of g.cells.values()) {
      if (info.number === undefined) continue;
      out.add(Math.round(info.number));
      out.add(Math.round(info.number * 100) / 100);
    }
  }
  return out;
}

/**
 * Numbers the written documents quote that no cell shows. Four digits and up
 * (amounts, balances), a year written as a bare number left out; a number
 * within 1 of a shown one counts as traced, since memos round.
 */
export function untracedNumbers(text: string, shown: Set<number>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const re = /(?<![\d.])(\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d{4,}(?:\.\d+)?)(?![\d,])/g;
  for (const m of text.matchAll(re)) {
    const raw = m[1];
    const n = Number(raw.replace(/,/g, ""));
    if (!Number.isFinite(n)) continue;
    if (!raw.includes(",") && n >= 1990 && n <= 2100) continue; // a year
    if (seen.has(raw)) continue;
    seen.add(raw);
    const near = [Math.round(n), Math.round(n) - 1, Math.round(n) + 1, Math.round(n * 100) / 100];
    if (near.some((x) => shown.has(x))) continue;
    out.push(raw);
  }
  return out;
}

/**
 * The audit of one submission's spreadsheets: student .xlsx files, the template
 * (for its Teacher Key tabs) when there is one, and the written documents' text.
 */
export async function auditSpreadsheets(args: {
  studentFiles: string[];
  templateFile: string | null;
  writtenText: string;
}): Promise<SpreadsheetAudit> {
  const notes: string[] = [];
  const items: SpreadsheetAuditItem[] = [];
  const sheets: SpreadsheetAudit["sheets"] = [];
  if (args.studentFiles.length === 0) {
    return {
      sheets,
      items,
      untracedNumbers: [],
      notes: ["No spreadsheet file (.xlsx) was handed in, so formulas could not be checked — only the numbers shown in the documents."],
    };
  }

  let keys: SheetGrid[] = [];
  if (args.templateFile) {
    try {
      keys = (await gridsOf(args.templateFile)).filter((g) => /key/i.test(g.name));
      if (keys.length === 0) notes.push("The template has no Teacher Key tab, so formulas were checked for being live, not against a key.");
    } catch {
      notes.push("The template spreadsheet could not be read, so formulas were checked for being live, not against a key.");
    }
  }

  const grids: SheetGrid[] = [];
  for (const file of args.studentFiles) {
    try {
      grids.push(...(await gridsOf(file)));
    } catch (err) {
      notes.push(`A spreadsheet could not be read: ${(err as Error).message}`);
    }
  }
  for (const grid of grids) {
    let formulaCells = 0;
    let constantCells = 0;
    for (const [ref, info] of grid.cells) {
      if (info.kind === "formula") formulaCells += 1;
      else if (info.kind === "number") constantCells += 1;
      else if (info.kind === "error") {
        items.push({ sheet: grid.name, cell: ref, kind: "error", detail: `shows ${info.text}` });
      }
    }
    sheets.push({ name: grid.name, formulaCells, constantCells });
    const key = matchKeySheet(grid, keys);
    const found = new Set<string>();
    if (key) {
      notes.push(`Sheet "${grid.name}" was checked against the Teacher Key tab "${key.name}".`);
      for (const item of againstKey(grid, key)) {
        items.push(item);
        found.add(`${item.sheet}!${item.cell}`);
      }
    }
    for (const item of hardCodedInColumns(grid)) {
      if (!found.has(`${item.sheet}!${item.cell}`)) items.push(item);
    }
    if (formulaCells === 0 && constantCells > 0) {
      items.push({ sheet: grid.name, cell: "—", kind: "hard-coded", detail: "no formulas at all: every number is typed in" });
    }
  }

  const untraced = untracedNumbers(args.writtenText, shownNumbers(grids));
  return {
    sheets,
    items: items.slice(0, MAX_ITEMS),
    untracedNumbers: untraced.slice(0, MAX_UNTRACED),
    notes,
  };
}

/** The audit as the Criterion A reader and the teacher see it. */
export function renderAudit(audit: SpreadsheetAudit | null): string {
  if (!audit) return "";
  const lines: string[] = [];
  for (const n of audit.notes) lines.push(`- ${n}`);
  for (const s of audit.sheets) lines.push(`- Sheet "${s.name}": ${s.formulaCells} formula cells, ${s.constantCells} typed numbers.`);
  const hard = audit.items.filter((i) => i.kind === "hard-coded");
  const differs = audit.items.filter((i) => i.kind === "differs-from-key");
  const errors = audit.items.filter((i) => i.kind === "error");
  if (hard.length > 0) lines.push(`- Hard-coded where a formula belongs: ${hard.map((i) => `${i.sheet}!${i.cell} (${i.detail})`).join("; ")}.`);
  if (errors.length > 0) lines.push(`- Cells showing an error: ${errors.map((i) => `${i.sheet}!${i.cell} ${i.detail}`).join("; ")}.`);
  if (differs.length > 0) lines.push(`- Formulas that differ from the Teacher Key (judge whether the student's route is valid): ${differs.map((i) => `${i.sheet}!${i.cell}: ${i.detail}`).join("; ")}.`);
  if (audit.untracedNumbers.length > 0) {
    lines.push(`- Numbers quoted in the written documents that no spreadsheet cell shows: ${audit.untracedNumbers.join(", ")}.`);
  } else if (audit.sheets.length > 0) {
    lines.push("- Every number of four or more digits quoted in the written documents appears in a spreadsheet cell.");
  }
  return lines.join("\n");
}
