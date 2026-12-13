// Builds the annotated copy of a student's paper, 100% locally (mupdf): each scanned
// page with a margin added on its right, and in that margin one short comment per
// question, level with the student's answer and joined to it by a line. A tick
// (green) for what is right, an arrow (amber) for what to improve, a cross (red)
// for what is wrong. The first page's margin carries the student and the level.
// A Criterion B or D paper ends with one more page: a table with a row per rubric
// strand (the band reached and why) and the teacher's overall comment.
//
// The pages are the page images the app already made from the scan, so the copy
// looks exactly like the paper the student handed in. Pure apart from mupdf (no DB,
// no "server-only"); the route gathers the data.

import * as mupdf from "mupdf";

export type AnnotationKind = "ok" | "improve" | "wrong";

/** One comment beside the paper. */
export type PaperAnnotation = {
  /** Stays the same while the teacher edits, so a row on screen keeps its place. */
  id: string;
  questionNumber: string;
  /** The page of the submission it sits on, counted from 1. */
  page: number;
  /** How far down that page the student's answer starts: 0 = top edge, 1 = bottom edge. */
  y: number;
  kind: AnnotationKind;
  /** Written to the student. */
  comment: string;
};

export type PaperHeader = {
  /** "Student name – Criterion D" */
  title: string;
  /** "Level: 7" — one line per criterion. */
  lines: string[];
};

/** The last page of a Criterion B or D paper. */
export type PaperSummaryPage = {
  /** "Student name — Level 6" */
  title: string;
  /** The task, printed smaller beside the title. */
  sub: string;
  rows: { label: string; level: string; why: string }[];
  comment: string;
};

export const KIND_STYLE: Record<AnnotationKind, { rgb: [number, number, number]; hex: string; mark: string; label: string }> = {
  ok: { rgb: [0.09, 0.5, 0.22], hex: "#17803a", mark: "✓", label: "Right" },
  improve: { rgb: [0.71, 0.41, 0.02], hex: "#b56905", mark: "→", label: "To improve" },
  wrong: { rgb: [0.76, 0.12, 0.12], hex: "#c21f1f", mark: "✗", label: "Wrong" },
};

/** The scanned page is drawn this wide (points); the margin is added beside it. */
const PAGE_W = 595;
const MARGIN_W = 300;
const BOX_X = PAGE_W + 14;
const BOX_W = MARGIN_W - 22;
const PAD = 4;
const SIZE = 9;
const LINE = 11.5;
const GAP = 5;

export type Fonts = { regular: mupdf.Font; bold: mupdf.Font; symbol: mupdf.Font; dingbats: mupdf.Font };
type Run = { font: mupdf.Font; text: string };

/** The fonts built into the PDF library: nothing to install, the same on every computer. */
export function loadFonts(): Fonts {
  return {
    regular: new mupdf.Font("Helvetica"),
    bold: new mupdf.Font("Helvetica-Bold"),
    symbol: new mupdf.Font("Symbol"),
    dingbats: new mupdf.Font("ZapfDingbats"),
  };
}

/** Characters the built-in fonts lack, written with ones they have. */
function plain(ch: string): string {
  const n = ch.normalize("NFKD");
  return n !== ch ? n : "?";
}

/** The text cut into runs, each in the first font that has its characters. */
function runsOf(text: string, base: mupdf.Font, f: Fonts): Run[] {
  const runs: Run[] = [];
  const push = (font: mupdf.Font, ch: string) => {
    const last = runs[runs.length - 1];
    if (last && last.font === font) last.text += ch;
    else runs.push({ font, text: ch });
  };
  const place = (ch: string, mayNormalise: boolean) => {
    if (ch === "−" && base.encodeCharacter(ch) === 0) ch = "-";
    // A combining mark (the bar of x-bar) the fonts cannot stack: left out, not a "?".
    if (/\p{M}/u.test(ch)) return;
    for (const font of [base, f.symbol, f.dingbats]) {
      if (font.encodeCharacter(ch.codePointAt(0)!) !== 0) return push(font, ch);
    }
    if (mayNormalise) for (const c of plain(ch)) place(c, false);
    else push(base, "?");
  };
  for (const ch of text) place(ch, true);
  return runs;
}

export function widthOf(text: string, base: mupdf.Font, f: Fonts, size: number): number {
  let w = 0;
  for (const run of runsOf(text, base, f)) {
    for (const ch of run.text) w += run.font.advanceGlyph(run.font.encodeCharacter(ch.codePointAt(0)!)) * size;
  }
  return w;
}

/** Breaks text into lines no wider than `max`; a word longer than a line is cut. */
export function wrapText(text: string, max: number, measure: (s: string) => number): string[] {
  const lines: string[] = [];
  for (const para of text.split(/\n+/)) {
    let line = "";
    for (let word of para.split(/\s+/).filter(Boolean)) {
      while (measure(word) > max) {
        let cut = word.length - 1;
        while (cut > 1 && measure(word.slice(0, cut)) > max - measure(line ? `${line} ` : "")) cut--;
        lines.push(line ? `${line} ${word.slice(0, cut)}` : word.slice(0, cut));
        line = "";
        word = word.slice(cut);
      }
      const next = line ? `${line} ${word}` : word;
      if (measure(next) <= max) line = next;
      else {
        lines.push(line);
        line = word;
      }
    }
    if (line) lines.push(line);
  }
  return lines.length ? lines : [""];
}

/**
 * Where each box goes down the margin: as near its answer as it can be without
 * covering the one above. If the last would run off the page, the boxes are
 * pushed back up from the bottom.
 */
export function placeBoxes(
  boxes: { anchor: number; height: number }[],
  top: number,
  bottom: number,
  gap = GAP
): number[] {
  const ys: number[] = [];
  let cursor = top;
  for (const b of boxes) {
    const y = Math.max(b.anchor - 8, cursor);
    ys.push(y);
    cursor = y + b.height + gap;
  }
  let limit = bottom;
  for (let i = boxes.length - 1; i >= 0; i--) {
    if (ys[i] + boxes[i].height > limit) ys[i] = Math.max(top, limit - boxes[i].height);
    limit = ys[i] - gap;
  }
  return ys;
}

export function drawText(dev: mupdf.Device, text: string, x: number, baseline: number, base: mupdf.Font, f: Fonts, size: number, rgb: [number, number, number]) {
  const t = new mupdf.Text();
  let trm: mupdf.Matrix = [size, 0, 0, -size, x, baseline];
  for (const run of runsOf(text, base, f)) trm = t.showString(run.font, trm, run.text);
  dev.fillText(t, mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, rgb, 1);
}

export function rectPath(x: number, y: number, w: number, h: number): mupdf.Path {
  const p = new mupdf.Path();
  p.rect(x, y, x + w, y + h);
  return p;
}

export const stroke = (w: number) => new mupdf.StrokeState({ lineCap: "Butt", lineJoin: "Miter", lineWidth: w, miterLimit: 10 });

/**
 * The annotated paper. `pages` are the submission's page images in order (PNG or
 * JPEG bytes). A comment whose page does not exist goes on the nearest one that does.
 */
export function buildAnnotatedPaper(args: {
  pages: Uint8Array[];
  annotations: PaperAnnotation[];
  header: PaperHeader;
  /** Adds the summary as a last page when it has anything to say. */
  summary?: PaperSummaryPage | null;
}): Buffer {
  const { pages, annotations, header, summary } = args;
  if (pages.length === 0) throw new Error("This paper has no pages to annotate.");
  const f = loadFonts();
  const rgbSpace = mupdf.ColorSpace.DeviceRGB;
  const I = mupdf.Matrix.identity;
  const out = new mupdf.Buffer();
  const writer = new mupdf.DocumentWriter(out, "pdf", "compress,compress-images,compress-fonts");
  let firstPageH = 842;

  pages.forEach((bytes, index) => {
    const image = new mupdf.Image(bytes);
    const pageH = (PAGE_W * image.getHeight()) / image.getWidth();
    if (index === 0) firstPageH = pageH;
    const dev = writer.beginPage([0, 0, PAGE_W + MARGIN_W, pageH]);
    dev.fillPath(rectPath(0, 0, PAGE_W + MARGIN_W, pageH), false, I, rgbSpace, [1, 1, 1], 1);
    dev.fillImage(image, [PAGE_W, 0, 0, pageH, 0, 0], 1);
    const rule = new mupdf.Path();
    rule.moveTo(PAGE_W, 0);
    rule.lineTo(PAGE_W, pageH);
    dev.strokePath(rule, stroke(0.5), I, rgbSpace, [0.85, 0.87, 0.9], 1);

    let top = 14;
    if (index === 0) {
      let y = 34;
      for (const line of wrapText(header.title, BOX_W, (s) => widthOf(s, f.bold, f, 12))) {
        drawText(dev, line, BOX_X, y, f.bold, f, 12, [0.07, 0.09, 0.15]);
        y += 16;
      }
      for (const text of header.lines) {
        for (const line of wrapText(text, BOX_W, (s) => widthOf(s, f.bold, f, 11.5))) {
          drawText(dev, line, BOX_X, y + 2, f.bold, f, 11.5, KIND_STYLE.wrong.rgb);
          y += 16;
        }
      }
      top = y + 2;
    }

    const here = annotations
      .filter((a) => a.comment.trim() && Math.min(pages.length, Math.max(1, Math.round(a.page) || 1)) === index + 1)
      .sort((a, b) => a.y - b.y);
    const laid = here.map((a) => {
      const text = `${KIND_STYLE[a.kind].mark} ${a.comment.trim()}`;
      const lines = wrapText(text, BOX_W - 2 * PAD, (s) => widthOf(s, f.regular, f, SIZE));
      return { a, lines, anchor: Math.min(1, Math.max(0, a.y)) * pageH, height: lines.length * LINE + 2 * PAD };
    });
    const ys = placeBoxes(laid, top, pageH - 10);
    laid.forEach((box, i) => {
      const rgb = KIND_STYLE[box.a.kind].rgb;
      const y = ys[i];
      const lead = new mupdf.Path();
      lead.moveTo(PAGE_W - 16, box.anchor);
      lead.lineTo(BOX_X, y + PAD + LINE / 2);
      dev.strokePath(lead, stroke(0.8), I, rgbSpace, rgb, 1);
      dev.fillPath(rectPath(BOX_X, y, BOX_W, box.height), false, I, rgbSpace, [1, 1, 1], 1);
      dev.strokePath(rectPath(BOX_X, y, BOX_W, box.height), stroke(1), I, rgbSpace, rgb, 1);
      box.lines.forEach((line, n) => drawText(dev, line, BOX_X + PAD, y + PAD + SIZE - 1 + n * LINE, f.regular, f, SIZE, rgb));
    });
    dev.close();
    writer.endPage();
  });
  if (summary && (summary.comment.trim() || summary.rows.some((r) => r.why.trim()))) {
    drawSummaryPage(writer, summary, f, firstPageH);
  }
  writer.close();
  return Buffer.from(out.asUint8Array());
}

const BLUE: [number, number, number] = [0.07, 0.36, 0.64];
const INK: [number, number, number] = [0.1, 0.11, 0.15];
const GRID: [number, number, number] = [0.6, 0.68, 0.78];

/**
 * The summary page: as wide as the other pages so the file prints as one, the
 * title, the strand table, then the comment. Taller than the scan only if the
 * words need it.
 */
function drawSummaryPage(writer: mupdf.DocumentWriter, summary: PaperSummaryPage, f: Fonts, minHeight: number) {
  const rgbSpace = mupdf.ColorSpace.DeviceRGB;
  const I = mupdf.Matrix.identity;
  const W = PAGE_W + MARGIN_W;
  const X = 56;
  const TABLE_W = W - 2 * X;
  const COL = [200, 76, TABLE_W - 276];
  const S = 12.5;
  const L = 16.5;
  const P = 6;

  const rows = summary.rows.map((r) => {
    const cells = [
      wrapText(r.label, COL[0] - 2 * P, (s) => widthOf(s, f.bold, f, S)),
      [r.level],
      wrapText(r.why.trim() || "—", COL[2] - 2 * P, (s) => widthOf(s, f.regular, f, S)),
    ];
    return { cells, height: Math.max(...cells.map((c) => c.length)) * L + 2 * P };
  });
  const comment = summary.comment.trim()
    ? wrapText(summary.comment.trim(), TABLE_W, (s) => widthOf(s, f.regular, f, S))
    : [];
  const headH = L + 2 * P;
  const tableH = rows.length > 0 ? headH + rows.reduce((sum, r) => sum + r.height, 0) : 0;
  const needed = 64 + 30 + tableH + (comment.length > 0 ? 26 + L + comment.length * L : 0) + 48;
  const H = Math.max(minHeight, needed);

  const dev = writer.beginPage([0, 0, W, H]);
  dev.fillPath(rectPath(0, 0, W, H), false, I, rgbSpace, [1, 1, 1], 1);

  let y = 64;
  drawText(dev, summary.title, X, y, f.bold, f, 18, BLUE);
  if (summary.sub.trim()) {
    const after = X + widthOf(summary.title, f.bold, f, 18) + 8;
    const sub = `·  ${summary.sub.trim().replace(/\s+/g, " ")}`;
    const room = W - X - after;
    const line = wrapText(sub, Math.max(60, room), (s) => widthOf(s, f.regular, f, 13))[0];
    drawText(dev, line, after, y, f.regular, f, 13, [0.3, 0.33, 0.4]);
  }
  y += 14;

  if (rows.length > 0) {
    const xs = [X, X + COL[0], X + COL[0] + COL[1]];
    dev.fillPath(rectPath(X, y, TABLE_W, headH), false, I, rgbSpace, BLUE, 1);
    ["Strand", "Level", "Why"].forEach((h, i) => drawText(dev, h, xs[i] + P, y + P + S - 1.5, f.bold, f, S, [1, 1, 1]));
    const top = y;
    y += headH;
    for (const row of rows) {
      row.cells.forEach((lines, i) =>
        lines.forEach((line, n) => drawText(dev, line, xs[i] + P, y + P + S - 1.5 + n * L, i === 0 ? f.bold : f.regular, f, S, INK))
      );
      y += row.height;
      const rule = new mupdf.Path();
      rule.moveTo(X, y);
      rule.lineTo(X + TABLE_W, y);
      dev.strokePath(rule, stroke(0.7), I, rgbSpace, GRID, 1);
    }
    for (const x of [X, xs[1], xs[2], X + TABLE_W]) {
      const side = new mupdf.Path();
      side.moveTo(x, top);
      side.lineTo(x, y);
      dev.strokePath(side, stroke(0.7), I, rgbSpace, GRID, 1);
    }
  }

  if (comment.length > 0) {
    y += 26;
    drawText(dev, "Comments", X, y, f.bold, f, S, INK);
    y += L + 1;
    comment.forEach((line, n) => drawText(dev, line, X, y + n * L, f.regular, f, S, INK));
  }
  dev.close();
  writer.endPage();
}
