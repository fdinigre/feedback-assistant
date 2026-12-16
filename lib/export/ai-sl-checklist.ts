import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { levelCell, type TargetLevel } from "@/lib/learning-targets/levels";

/**
 * Fills in a copy of the AI SL learning targets checklist for one student. The
 * workbook is changed as XML inside the zip, cell by cell, so everything else in
 * it (formulas, conditional colours, the My progress tab and its chart, column
 * widths) stays as in the template.
 *
 * The student's copy has two ratings side by side (see addSelfRatingToTopic):
 *   H  Teacher rating: the level from the app, as the dropdown's own text
 *      ("3 🟢 Confident"). The progress bars, XP, badges and the My progress tab
 *      count this one, as the template's formulas already read column H.
 *   L  My rating: the student's own, a yellow dropdown starting "Not rated";
 *   M  Me vs teacher: a formula comparing the two.
 * And the teacher's side of a row:
 *   J  the date of the rating;
 *   K  notes: for targets not yet secured, past-paper questions to practise.
 * The GDC skills sheet stays a self-rating sheet, as in the template.
 * The workbook recalculates on opening, so every formula follows the ratings.
 */

export const CHECKLIST_TEMPLATE = path.join(process.cwd(), "lib", "learning-targets", "ai-sl-checklist.xlsx");

export type ChecklistFill = {
  sheet: string;
  row: number;
  level: TargetLevel;
  /** YYYY-MM-DD, or null to leave the date empty. */
  date: string | null;
  note: string;
};

function escapeXml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Days since 1899-12-30, the way a spreadsheet stores a date. */
export function excelDate(date: string): number {
  const t = Date.parse(`${date.slice(0, 10)}T00:00:00Z`);
  return Math.round((t - Date.UTC(1899, 11, 30)) / 86_400_000);
}

/** The path inside the zip of each sheet, by the name on its tab. */
async function sheetPaths(zip: JSZip): Promise<Map<string, string>> {
  const workbook = await zip.file("xl/workbook.xml")!.async("string");
  const rels = await zip.file("xl/_rels/workbook.xml.rels")!.async("string");
  const target = new Map<string, string>();
  for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[0])?.[1];
    const t = /\bTarget="([^"]+)"/.exec(m[0])?.[1];
    if (id && t) target.set(id, t.startsWith("/") ? t.slice(1) : `xl/${t}`);
  }
  const out = new Map<string, string>();
  for (const m of workbook.matchAll(/<sheet\b[^>]*>/g)) {
    const name = /\bname="([^"]+)"/.exec(m[0])?.[1];
    const rid = /\br:id="([^"]+)"/.exec(m[0])?.[1];
    if (name && rid && target.has(rid)) {
      out.set(name.replace(/&amp;/g, "&"), target.get(rid)!);
    }
  }
  return out;
}

/** Replaces one cell, keeping its style; a cell the row does not have yet is added in column order. */
function setCell(sheetXml: string, ref: string, inner: string): string {
  const rowNumber = ref.replace(/^[A-Z]+/, "");
  const rowRe = new RegExp(`<row r="${rowNumber}"[^>]*>[\\s\\S]*?</row>`);
  const rowMatch = rowRe.exec(sheetXml);
  if (!rowMatch) throw new Error(`Row ${rowNumber} is not in the checklist template`);
  const rowXml = rowMatch[0];
  const cellRe = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>[\\s\\S]*?</c>)`);
  const cell = cellRe.exec(rowXml);
  let nextRow: string;
  if (cell) {
    const attrs = cell[1].replace(/\s+t="[^"]*"/, "");
    nextRow = rowXml.replace(cellRe, `<c r="${ref}"${attrs}${inner}`);
  } else {
    nextRow = rowXml.replace(/<\/row>$/, `<c r="${ref}"${inner}</row>`);
  }
  return sheetXml.slice(0, rowMatch.index) + nextRow + sheetXml.slice(rowMatch.index + rowXml.length);
}

const text = (value: string) => ` t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`;
const number = (value: number) => `><v>${value}</v></c>`;
const empty = "/>";

/** Replaces a cell's text, keeping its style; a cell that is not there is left out. */
function setText(xml: string, ref: string, value: string): string {
  return new RegExp(`<c r="${ref}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`).test(xml) ? setCell(xml, ref, text(value)) : xml;
}

const formula = (f: string) => ` t="str"><f>${escapeXml(f)}</f><v></v></c>`;

/**
 * One Topic sheet with the student's own rating beside the teacher's: H becomes
 * "Teacher rating" (no longer a dropdown, in the row's own colours), L the
 * student's "My rating" dropdown with the template's yellow cell and colours,
 * M the comparison, and a new row 5 counts the student's own view.
 */
export function addSelfRatingToTopic(xml: string): string {
  const last = Number(/<dimension ref="A1:K(\d+)"\/>/.exec(xml)?.[1]);
  if (!Number.isFinite(last) || last < 7) throw new Error("Unexpected Topic sheet in the checklist template");
  const total = last - 6;
  const range = (col: string) => `$${col}$7:$${col}$${last}`;
  let out = xml
    .replace(`<dimension ref="A1:K${last}"/>`, `<dimension ref="A1:M${last}"/>`)
    .replace(`<autoFilter ref="A6:K${last}"/>`, `<autoFilter ref="A6:M${last}"/>`)
    .replace(
      "</cols>",
      '<col width="21" customWidth="1" style="75" min="12" max="12"/><col width="20" customWidth="1" style="75" min="13" max="13"/></cols>'
    );

  for (let r = 7; r <= last; r++) {
    const row = new RegExp(`<row r="${r}"[^>]*>[\\s\\S]*?</row>`).exec(out)?.[0];
    if (!row) continue;
    const dStyle = /<c r="D\d+" s="(\d+)"/.exec(row)?.[1];
    const hStyle = /<c r="H\d+" s="(\d+)"/.exec(row)?.[1];
    if (!dStyle || !hStyle) continue;
    const compare =
      `IF(OR(LEFT(L${r},1)="0",LEFT(H${r},1)="0"),"",IF(LEFT(L${r},1)=LEFT(H${r},1),"✔ Same",` +
      `IF(LEFT(L${r},1)>LEFT(H${r},1),"↑ You rate higher","↓ You rate lower")))`;
    const next = row
      .replace(`<c r="H${r}" s="${hStyle}"`, `<c r="H${r}" s="${dStyle}"`)
      .replace(
        /<\/row>$/,
        `<c r="L${r}" s="${hStyle}"${text(levelCell(0))}<c r="M${r}" s="${dStyle}"${formula(compare)}</row>`
      );
    out = out.replace(row, next);
  }

  out = setText(out, "H6", "Teacher rating");
  out = setCell(out, "L6", ` s="45"${text("My rating ▼")}`);
  out = setCell(out, "M6", ` s="46"${text("Me vs teacher")}`);
  out = setText(out, "G3", "H is your teacher's rating. Rate yourself in the yellow column L.");
  const secure = (col: string) => `(COUNTIF(${range(col)},"3*")+COUNTIF(${range(col)},"4*"))`;
  const row5 =
    `<row r="5"><c r="A5" s="12"${text("My rating")}` +
    `<c r="B5" s="44"${formula(
      `${secure("L")}&" of ${total} secure by my own rating   ·   "&COUNTIF(${range("M")},"✔*")&" the same as my teacher's"`
    )}</row>`;
  out = out.replace(/(<row r="4"[^>]*>[\s\S]*?<\/row>)/, `$1${row5}`);

  // The dropdown moves to the student's column; H keeps its colours, and L gets the same ones.
  out = out.replace(`<dataValidation sqref="H7:H${last}"`, `<dataValidation sqref="L7:L${last}"`);
  const cf = new RegExp(`<conditionalFormatting sqref="H7:H${last}">[\\s\\S]*?</conditionalFormatting>`).exec(out)?.[0];
  if (cf) {
    let priority = 20;
    const copy = cf
      .replace(`sqref="H7:H${last}"`, `sqref="L7:L${last}"`)
      .replace(/\$H7/g, "$L7")
      .replace(/priority="\d+"/g, () => `priority="${priority++}"`);
    out = out.replace(cf, cf + copy);
  }
  return out;
}

/** The How to use wording for a copy with both ratings. */
const HOW_TO_USE: Record<string, string> = {
  C10: "Column H is your teacher's rating, from your marked work. In the yellow column L, pick your own rating from the dropdown (in Google Sheets click the small arrow ▾). Column M compares the two: ✔ Same, ↑ You rate higher, ↓ You rate lower.",
  C11: "Column J is the date of your teacher's rating. Column K suggests past-paper questions for the targets you have not secured yet; add your own notes there too.",
  C25: "Rating yourself higher than you really are only hides what you need to practise. Where you and your teacher disagree, try the past papers in column K, or ask.",
  C28: "find the first term to pass a value (solve for n, then round correctly)  →  Teacher rating: 2 🟡 Getting there  →  My rating: 3 🟢 Confident  →  ↑ You rate higher  →  Notes: redo 21M.1.SL.TZ1.8",
};
const MY_PROGRESS_A2 =
  "Updates by itself from your teacher's ratings (column H on each topic tab). Secure = 🟢 Confident or ⭐ Exam ready. Your own ratings are counted at the top of each topic tab.";

/** Turns the template into the student's copy with both ratings. */
async function addSelfRating(zip: JSZip, paths: Map<string, string>): Promise<void> {
  const edit = async (sheet: string, change: (xml: string) => string) => {
    const file = paths.get(sheet);
    if (!file || !zip.file(file)) throw new Error(`The checklist template has no sheet "${sheet}"`);
    zip.file(file, change(await zip.file(file)!.async("string")), { createFolders: false });
  };
  for (const n of [1, 2, 3, 4, 5]) await edit(`Topic ${n}`, addSelfRatingToTopic);
  await edit("How to use", (xml) => Object.entries(HOW_TO_USE).reduce((x, [ref, v]) => setText(x, ref, v), xml));
  await edit("My progress", (xml) => setText(xml, "A2", MY_PROGRESS_A2));
  const workbook = await zip.file("xl/workbook.xml")!.async("string");
  zip.file(
    "xl/workbook.xml",
    workbook.replace(/('Topic \d'!\$A\$6:\$)K(\$\d+<\/definedName>)/g, "$1M$2"),
    { createFolders: false }
  );
}

/** A filled-in copy of the checklist workbook. */
export async function fillChecklist(template: Buffer, fills: ChecklistFill[]): Promise<Buffer> {
  const zip = await JSZip.loadAsync(template, { createFolders: false });
  const paths = await sheetPaths(zip);
  await addSelfRating(zip, paths);
  const bySheet = new Map<string, ChecklistFill[]>();
  for (const f of fills) bySheet.set(f.sheet, [...(bySheet.get(f.sheet) ?? []), f]);
  for (const [sheet, rows] of bySheet) {
    const file = paths.get(sheet);
    if (!file || !zip.file(file)) throw new Error(`The checklist template has no sheet "${sheet}"`);
    let xml = await zip.file(file)!.async("string");
    for (const f of rows) {
      xml = setCell(xml, `H${f.row}`, text(levelCell(f.level)));
      xml = setCell(xml, `J${f.row}`, f.date ? number(excelDate(f.date)) : empty);
      xml = setCell(xml, `K${f.row}`, f.note ? text(f.note) : empty);
    }
    zip.file(file, xml, { createFolders: false });
  }
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
}

export function readChecklistTemplate(): Buffer {
  return fs.readFileSync(CHECKLIST_TEMPLATE);
}
