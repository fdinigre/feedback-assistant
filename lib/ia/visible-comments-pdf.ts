// The student's IA draft with every comment printed beside it, 100% locally (mupdf).
// The page keeps its size and gets a margin on each side; each comment is a box in
// its criterion's colour, level with its highlight and carrying the same number as
// the small badge at the start of that highlight. A comment that speaks for several
// criteria (repeated comments merged into one) is a grey box naming all of them.
// The first page carries the colour key.
//
// Pure apart from mupdf (no DB, no "server-only"); lib/ia/annotate-pdf.ts decides
// what the comments are and where their highlights sit.

import * as mupdf from "mupdf";
import { drawText, loadFonts, rectPath, stroke, widthOf, type Fonts } from "@/lib/annotate/annotated-paper";

type RGB = [number, number, number];

export type VisibleItem = {
  /** Page of the draft, counted from 1. */
  page: number;
  /** The highlighted words, line by line (or the one box the teacher drew), in the page's own coordinates. */
  quads: mupdf.Quad[];
  /** A box the teacher drew rather than highlighted words. */
  drawn: boolean;
  /** The criteria this comment speaks for, each with its colour: one, or several for a merged comment. */
  tags: { name: string; rgb: RGB }[];
  comment: string;
};

const MARGIN = 262;
const BOX_W = 240;
const GAP = 3;
const SIZES = [7, 6.6, 6.2, 5.8, 5.4, 5];
const INK: RGB = [0.12, 0.16, 0.22];
const GREY: RGB = [0.42, 0.45, 0.5];
const NEUTRAL: RGB = [0.6, 0.66, 0.76];
const NEUTRAL_HIGHLIGHT: RGB = [0.8, 0.84, 0.9];

const dark = (c: RGB): RGB => [c[0] * 0.5, c[1] * 0.5, c[2] * 0.5];
const tint = (c: RGB, k = 0.28): RGB => [1 - (1 - c[0]) * k, 1 - (1 - c[1]) * k, 1 - (1 - c[2]) * k];

type Word = { text: string; bold: boolean; rgb: RGB };
type Rect = { x0: number; y0: number; x1: number; y1: number };

function rectOf(q: mupdf.Quad): Rect {
  const xs = [q[0], q[2], q[4], q[6]];
  const ys = [q[1], q[3], q[5], q[7]];
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** The comment as styled words: the criteria in bold in their colours, then the comment. */
function wordsOf(item: VisibleItem): Word[] {
  const words: Word[] = [];
  item.tags.forEach((t, i) => {
    if (i > 0) words.push({ text: "+", bold: false, rgb: GREY });
    for (const w of t.name.split(/\s+/)) words.push({ text: w, bold: true, rgb: dark(t.rgb) });
  });
  for (const w of item.comment.split(/\s+/).filter(Boolean)) words.push({ text: w, bold: false, rgb: INK });
  return words;
}

function wrapWords(words: Word[], max: number, size: number, f: Fonts): Word[][] {
  const space = widthOf(" ", f.regular, f, size);
  const lines: Word[][] = [[]];
  let x = 0;
  for (const w of words) {
    const width = widthOf(w.text, w.bold ? f.bold : f.regular, f, size);
    if (x > 0 && x + width > max) {
      lines.push([]);
      x = 0;
    }
    lines[lines.length - 1].push(w);
    x += width + space;
  }
  return lines;
}

function circle(cx: number, cy: number, r: number): mupdf.Path {
  const k = 0.5523 * r;
  const p = new mupdf.Path();
  p.moveTo(cx + r, cy);
  p.curveTo(cx + r, cy + k, cx + k, cy + r, cx, cy + r);
  p.curveTo(cx - k, cy + r, cx - r, cy + k, cx - r, cy);
  p.curveTo(cx - r, cy - k, cx - k, cy - r, cx, cy - r);
  p.curveTo(cx + k, cy - r, cx + r, cy - k, cx + r, cy);
  p.closePath();
  return p;
}

type Placed = { item: VisibleItem; n: number; first: Rect; lines: Word[][]; h: number; y: number; right: boolean };

/**
 * Which margin each comment goes in and how far down: as near its highlight as it
 * can be, on the side with room; a column that would run off the page is pushed
 * back up from the bottom. False when the comments do not fit at this size.
 */
export function layoutComments(boxes: { top: number; h: number; y: number; right: boolean }[], pageH: number, leftTop: number): boolean {
  const cursor = { left: leftTop, right: 12 };
  for (const b of boxes) {
    const yRight = Math.max(cursor.right, b.top - 6);
    const yLeft = Math.max(cursor.left, b.top - 6);
    b.right = yRight <= yLeft;
    b.y = b.right ? yRight : yLeft;
    cursor[b.right ? "right" : "left"] = b.y + b.h + GAP;
  }
  let fits = true;
  for (const right of [false, true]) {
    const column = boxes.filter((b) => b.right === right);
    let limit = pageH - 10;
    for (let i = column.length - 1; i >= 0; i--) {
      if (column[i].y + column[i].h > limit) column[i].y = limit - column[i].h;
      limit = column[i].y - GAP;
    }
    if (column.length > 0 && column[0].y < (right ? 8 : leftTop - 4)) fits = false;
  }
  return fits;
}

export function buildVisibleCommentsPdf(args: {
  pdfBytes: Uint8Array;
  items: VisibleItem[];
  /** The colour key printed on the first page. */
  key: { name: string; rgb: RGB }[];
}): Buffer {
  const { items, key } = args;
  const src = mupdf.Document.openDocument(args.pdfBytes, "application/pdf").asPDF();
  if (!src) throw new Error("The draft is not a PDF.");
  const f = loadFonts();
  const rgb = mupdf.ColorSpace.DeviceRGB;
  const I = mupdf.Matrix.identity;
  const out = new mupdf.Buffer();
  const writer = new mupdf.DocumentWriter(out, "pdf", "compress,compress-images,compress-fonts");
  const keyH = 22 + 11 * key.length + 26;
  // The usual case: the student's pages are kept exactly as they are (their own
  // fonts, text and pictures untouched) and only made wider; what is drawn here is
  // laid over them. A page that is rotated cannot be widened that way, so then
  // every page is redrawn into the new document instead.
  const keepPages = pagesCanBeWidened(src);

  for (let index = 0; index < src.countPages(); index++) {
    const page = src.loadPage(index);
    const [bx0, by0, bx1, by1] = page.getBounds();
    const W = bx1 - bx0;
    const H = by1 - by0;
    const dev = writer.beginPage([0, 0, W + 2 * MARGIN, H]);
    if (!keepPages) {
      dev.fillPath(rectPath(0, 0, W + 2 * MARGIN, H), false, I, rgb, [1, 1, 1], 1);
      page.run(dev, mupdf.Matrix.translate(MARGIN - bx0, -by0));
    }
    const X = (x: number) => x + MARGIN - bx0;
    const Y = (y: number) => y - by0;

    const here = items
      .filter((it) => it.page === index + 1 && it.quads.length > 0)
      .map((item) => {
        const rects = item.quads.map(rectOf).sort((a, b) => a.y0 - b.y0 || a.x0 - b.x0);
        return { item, rects };
      })
      .sort((a, b) => a.rects[0].y0 - b.rects[0].y0 || a.rects[0].x0 - b.rects[0].x0);

    // The highlights, as a highlighter lays them: multiplied onto the page, each once.
    const seen = new Set<string>();
    for (const { item, rects } of here) {
      const colour = item.tags.length > 1 ? NEUTRAL_HIGHLIGHT : item.tags[0].rgb;
      for (const r of rects) {
        const id = `${Math.round(r.x0)}:${Math.round(r.y0)}:${Math.round(r.x1)}:${Math.round(r.y1)}:${colour.join()}`;
        if (seen.has(id)) continue;
        seen.add(id);
        const area: mupdf.Rect = [X(r.x0), Y(r.y0), X(r.x1), Y(r.y1)];
        const path = rectPath(area[0], area[1], area[2] - area[0], area[3] - area[1]);
        dev.beginGroup(area, rgb, false, false, "Multiply", item.drawn ? 0.3 : 0.45);
        dev.fillPath(path, false, I, rgb, colour, 1);
        dev.endGroup();
        if (item.drawn) dev.strokePath(path, stroke(0.8), I, rgb, dark(colour), 1);
      }
    }

    // Everything else is drawn plainly. Said outright, because the highlighter's way of
    // mixing colours otherwise stays switched on, and white drawn that way is invisible.
    dev.beginGroup([0, 0, W + 2 * MARGIN, H], rgb, false, false, "Normal", 1);

    // The edges of the student's page.
    for (const x of [MARGIN, MARGIN + W]) {
      const rule = new mupdf.Path();
      rule.moveTo(x, 0);
      rule.lineTo(x, H);
      dev.strokePath(rule, stroke(0.5), I, rgb, [0.85, 0.87, 0.9], 1);
    }

    if (index === 0) {
      const kx = MARGIN - 14 - BOX_W;
      let ky = 22;
      drawText(dev, "Colour key", kx, ky, f.bold, f, 8, INK);
      ky += 14;
      for (const k of key) {
        dev.fillPath(rectPath(kx, ky - 6, 16, 7.5), false, I, rgb, tint(k.rgb, 0.55), 1);
        dev.strokePath(rectPath(kx, ky - 6, 16, 7.5), stroke(0.6), I, rgb, dark(k.rgb), 1);
        drawText(dev, k.name, kx + 21, ky, f.regular, f, 7, INK);
        ky += 11;
      }
      drawText(dev, "Each comment has the same number as the highlight it is about.", kx, ky + 2, f.regular, f, 6.5, GREY);
      drawText(dev, "A grey box is one comment that matters for several criteria.", kx, ky + 10.5, f.regular, f, 6.5, GREY);
    }

    // The smallest of a few sizes at which every comment of the page fits.
    let placed: Placed[] = [];
    let size = SIZES[0];
    for (size of SIZES) {
      const s = size;
      placed = here.map(({ item, rects }, i) => {
        const lines = wrapWords(wordsOf(item), BOX_W - 26, s, f);
        return { item, n: i + 1, first: rects[0], lines, h: lines.length * s * 1.2 + 6, y: 0, right: true };
      });
      const boxes = placed.map((p) => ({ top: Y(p.first.y0), h: p.h, y: 0, right: true }));
      const fits = layoutComments(boxes, H, 12 + (index === 0 ? keyH : 0));
      placed.forEach((p, i) => {
        p.y = boxes[i].y;
        p.right = boxes[i].right;
      });
      if (fits) break;
    }

    const badge = (cx: number, cy: number, n: number, colour: RGB, r: number) => {
      dev.fillPath(circle(cx, cy, r), false, I, rgb, dark(colour), 1);
      dev.strokePath(circle(cx, cy, r), stroke(0.5), I, rgb, [1, 1, 1], 1);
      const text = String(n);
      const fs = n < 10 ? 6.6 : 5.8;
      drawText(dev, text, cx - widthOf(text, f.bold, f, fs) / 2, cy + fs * 0.36, f.bold, f, fs, [1, 1, 1]);
    };

    const badgesAt = new Map<string, number>();
    const space = widthOf(" ", f.regular, f, size);
    for (const p of placed) {
      const multi = p.item.tags.length > 1;
      const colour = multi ? NEUTRAL : p.item.tags[0].rgb;
      const x = p.right ? MARGIN + W + 14 : MARGIN - 14 - BOX_W;
      dev.fillPath(rectPath(x, p.y, BOX_W, p.h), false, I, rgb, multi ? [0.97, 0.97, 0.98] : tint(colour), 1);
      // The criteria's colours down the edge nearest the page.
      const seg = p.h / p.item.tags.length;
      p.item.tags.forEach((t, k) => {
        dev.fillPath(rectPath(p.right ? x : x + BOX_W - 4, p.y + k * seg, 4, seg), false, I, rgb, t.rgb, 1);
      });
      dev.strokePath(rectPath(x, p.y, BOX_W, p.h), stroke(0.9), I, rgb, dark(colour), 1);
      badge(x + (p.right ? 12 : 8), p.y + 8, p.n, colour, 5);
      const tx = x + (p.right ? 21 : 17);
      p.lines.forEach((line, li) => {
        let cx = tx;
        for (const w of line) {
          const font = w.bold ? f.bold : f.regular;
          drawText(dev, w.text, cx, p.y + 3 + size + li * size * 1.2 - 0.6, font, f, size, w.rgb);
          cx += widthOf(w.text, font, f, size) + space;
        }
      });
      // The same number at the start of the highlight; several at one spot sit side by side.
      const spot = `${Math.round(p.first.x0 / 4)}:${Math.round(p.first.y0 / 4)}`;
      const k = badgesAt.get(spot) ?? 0;
      badgesAt.set(spot, k + 1);
      badge(X(p.first.x0) + 1 + k * 10.2, Y(p.first.y0) - 1, p.n, colour, 4.8);
    }
    dev.endGroup();
    dev.close();
    writer.endPage();
  }
  writer.close();
  if (!keepPages) return Buffer.from(out.asUint8Array());

  const drawn = mupdf.Document.openDocument(out.asUint8Array(), "application/pdf").asPDF()!;
  for (let index = 0; index < src.countPages(); index++) {
    const pageObj = (src.loadPage(index) as mupdf.PDFPage).getObject();
    const [x0, y0, x1, y1] = visibleBox(pageObj);
    const wide = [x0 - MARGIN, y0, x1 + MARGIN, y1];
    const box = src.newArray();
    for (const v of wide) box.push(src.newReal(v));
    pageObj.put("MediaBox", box);
    pageObj.put("CropBox", box);
    for (const other of ["TrimBox", "ArtBox", "BleedBox"]) pageObj.delete(other);

    // What was drawn for this page, as one object the page can show on top of itself.
    const from = (drawn.loadPage(index) as mupdf.PDFPage).getObject();
    const form = src.newDictionary();
    form.put("Type", src.newName("XObject"));
    form.put("Subtype", src.newName("Form"));
    const bbox = src.newArray();
    for (const v of [0, 0, wide[2] - wide[0], wide[3] - wide[1]]) bbox.push(src.newReal(v));
    form.put("BBox", bbox);
    form.put("Resources", src.graftObject(from.get("Resources")));
    const overlay = src.addStream(contentsOf(from), form);

    let resources = pageObj.get("Resources");
    if (resources.isNull()) {
      // Shared with other pages through the page tree: this page gets its own copy to add to.
      const inherited = pageObj.getInheritable("Resources");
      resources = src.newDictionary();
      if (!inherited.isNull()) inherited.forEach((value, name) => resources.put(name, value));
      pageObj.put("Resources", resources);
    }
    let xobjects = resources.get("XObject");
    if (xobjects.isNull()) {
      xobjects = src.newDictionary();
      resources.put("XObject", xobjects);
    }
    const name = `FbaComments${index + 1}`;
    xobjects.put(name, overlay);

    // The page's own content, kept inside its old edges, then the comments over it.
    const before = src.addStream(`q ${x0} ${y0} ${x1 - x0} ${y1 - y0} re W n\n`, src.newDictionary());
    const after = src.addStream(`\nQ\nq 1 0 0 1 ${wide[0]} ${wide[1]} cm /${name} Do Q\n`, src.newDictionary());
    const old = pageObj.get("Contents");
    const contents = src.newArray();
    contents.push(before);
    if (old.isArray()) for (let k = 0; k < old.length; k++) contents.push(old.get(k));
    else if (!old.isNull()) contents.push(old);
    contents.push(after);
    pageObj.put("Contents", contents);
  }
  return Buffer.from(src.saveToBuffer("garbage,compress").asUint8Array());
}

/** True when no page is rotated or scaled, so a page can be widened by moving its edges. */
function pagesCanBeWidened(doc: mupdf.PDFDocument): boolean {
  for (let i = 0; i < doc.countPages(); i++) {
    const obj = (doc.loadPage(i) as mupdf.PDFPage).getObject();
    const rotate = obj.getInheritable("Rotate");
    if (!rotate.isNull() && rotate.asNumber() % 360 !== 0) return false;
    if (!obj.get("UserUnit").isNull()) return false;
  }
  return true;
}

/** The part of a page a viewer shows, in the PDF's own coordinates: [left, bottom, right, top]. */
function visibleBox(pageObj: mupdf.PDFObject): [number, number, number, number] {
  const read = (key: string): number[] | null => {
    const b = pageObj.getInheritable(key);
    if (b.isNull() || !b.isArray() || b.length < 4) return null;
    return [0, 1, 2, 3].map((k) => b.get(k).asNumber());
  };
  const media = read("MediaBox") ?? [0, 0, 595, 842];
  const crop = read("CropBox") ?? media;
  const norm = (b: number[]) => [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])];
  const m = norm(media);
  const c = norm(crop);
  return [Math.max(m[0], c[0]), Math.max(m[1], c[1]), Math.min(m[2], c[2]), Math.min(m[3], c[3])];
}

/** A page's drawing instructions as one piece. */
function contentsOf(pageObj: mupdf.PDFObject): Uint8Array {
  const c = pageObj.get("Contents");
  const parts: Uint8Array[] = [];
  if (c.isArray()) for (let k = 0; k < c.length; k++) parts.push(c.get(k).readStream().asUint8Array());
  else if (!c.isNull()) parts.push(c.readStream().asUint8Array());
  const joined = Buffer.concat(parts.flatMap((p) => [Buffer.from(p), Buffer.from("\n")]));
  return new Uint8Array(joined);
}
