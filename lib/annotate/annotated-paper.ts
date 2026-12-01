// Builds the annotated copy of a student's paper, 100% locally (mupdf): each scanned
// page with a margin added on its right, and in that margin one short comment per
// question, level with the student's answer and joined to it by a line. A tick
// (green) for what is right, an arrow (amber) for what to improve, a cross (red)
// for what is wrong. The first page's margin carries the student and the level.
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

type Fonts = { regular: mupdf.Font; bold: mupdf.Font; symbol: mupdf.Font; dingbats: mupdf.Font };
type Run = { font: mupdf.Font; text: string };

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

function widthOf(text: string, base: mupdf.Font, f: Fonts, size: number): number {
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

function drawText(dev: mupdf.Device, text: string, x: number, baseline: number, base: mupdf.Font, f: Fonts, size: number, rgb: [number, number, number]) {
  const t = new mupdf.Text();
  let trm: mupdf.Matrix = [size, 0, 0, -size, x, baseline];
  for (const run of runsOf(text, base, f)) trm = t.showString(run.font, trm, run.text);
  dev.fillText(t, mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB, rgb, 1);
}

function rectPath(x: number, y: number, w: number, h: number): mupdf.Path {
  const p = new mupdf.Path();
  p.rect(x, y, x + w, y + h);
  return p;
}

const stroke = (w: number) => new mupdf.StrokeState({ lineCap: "Butt", lineJoin: "Miter", lineWidth: w, miterLimit: 10 });

/**
 * The annotated paper. `pages` are the submission's page images in order (PNG or
 * JPEG bytes). A comment whose page does not exist goes on the nearest one that does.
 */
export function buildAnnotatedPaper(args: {
  pages: Uint8Array[];
  annotations: PaperAnnotation[];
  header: PaperHeader;
}): Buffer {
  const { pages, annotations, header } = args;
  if (pages.length === 0) throw new Error("This paper has no pages to annotate.");
  const f: Fonts = {
    regular: new mupdf.Font("Helvetica"),
    bold: new mupdf.Font("Helvetica-Bold"),
    symbol: new mupdf.Font("Symbol"),
    dingbats: new mupdf.Font("ZapfDingbats"),
  };
  const rgbSpace = mupdf.ColorSpace.DeviceRGB;
  const I = mupdf.Matrix.identity;
  const out = new mupdf.Buffer();
  const writer = new mupdf.DocumentWriter(out, "pdf", "compress,compress-images,compress-fonts");

  pages.forEach((bytes, index) => {
    const image = new mupdf.Image(bytes);
    const pageH = (PAGE_W * image.getHeight()) / image.getWidth();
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
  writer.close();
  return Buffer.from(out.asUint8Array());
}
