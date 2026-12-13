// Note: no "server-only" import here (unlike lib/db and lib/ai) — this module
// handles no secrets/keys, and needs to run standalone via `npx tsx scripts/test-pdf.mts`
// outside of Next's bundler, where the server-only guard throws unconditionally.
import fs from "node:fs";
import path from "node:path";
import * as mupdf from "mupdf";
import sharp from "sharp";
import type { NameMask } from "@/lib/types";
import { splitRanges, type PageRange } from "@/lib/intake/split";

const DPI = 150;
const POINTS_PER_INCH = 72;
const SCALE = DPI / POINTS_PER_INCH;

/**
 * Rasterizes every page of a PDF to a PNG (~150 DPI) in outDir.
 * Returns the ordered list of PNG file paths (one per page, 1-indexed filenames).
 */
/** Number of pages in a PDF, without rendering any of them. */
export function pdfPageCount(pdfPath: string): number {
  const doc = mupdf.Document.openDocument(pdfPath) as mupdf.PDFDocument;
  return doc.countPages();
}

/**
 * Splits a PDF into consecutive parts of `pagesPerPart` pages, in order; the last
 * part takes whatever is left. For a class scanned into one file, one test after
 * another. Each part is a PDF of its own, ready to save, with the pages it holds.
 */
export function splitPdf(
  bytes: Uint8Array,
  pagesPerPart: number
): { pageCount: number; parts: { range: PageRange; bytes: Buffer }[] } {
  if (!Number.isInteger(pagesPerPart) || pagesPerPart < 1) {
    throw new Error("pages per test must be a whole number of 1 or more");
  }
  const src = mupdf.Document.openDocument(bytes, "application/pdf").asPDF();
  if (!src) throw new Error("not a PDF");
  const pageCount = src.countPages();
  const parts = splitRanges(pageCount, pagesPerPart).map((range) => {
    const part = new mupdf.PDFDocument();
    for (let p = range.from; p <= range.to; p++) part.graftPage(-1, src, p - 1);
    return { range, bytes: Buffer.from(part.saveToBuffer("garbage,compress").asUint8Array()) };
  });
  return { pageCount, parts };
}

/**
 * Renders a single page of a PDF to `outPath`, creating the directory as
 * needed. Used for previews, where rasterizing a whole paper to show one page
 * would be wasteful.
 */
export function rasterizePdfPage(pdfPath: string, pageNumber: number, outPath: string): void {
  const doc = mupdf.Document.openDocument(pdfPath) as mupdf.PDFDocument;
  if (pageNumber < 1 || pageNumber > doc.countPages()) {
    throw new Error(`rasterizePdfPage: page ${pageNumber} is out of range`);
  }
  const dir = path.dirname(outPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

  const page = doc.loadPage(pageNumber - 1);
  const pixmap = page.toPixmap(mupdf.Matrix.scale(SCALE, SCALE), mupdf.ColorSpace.DeviceRGB, false);
  fs.writeFileSync(outPath, pixmap.asPNG());
}

export async function rasterizePdf(pdfPath: string, outDir: string): Promise<string[]> {
  if (!fs.existsSync(outDir)) {
    fs.mkdirSync(outDir, { recursive: true });
  }

  const doc = mupdf.Document.openDocument(pdfPath) as mupdf.PDFDocument;
  const pageCount = doc.countPages();
  const matrix = mupdf.Matrix.scale(SCALE, SCALE);
  const outputPaths: string[] = [];

  for (let i = 0; i < pageCount; i++) {
    const page = doc.loadPage(i);
    const pixmap = page.toPixmap(matrix, mupdf.ColorSpace.DeviceRGB, false);
    const png = pixmap.asPNG();
    const outPath = path.join(outDir, `page-${i + 1}.png`);
    fs.writeFileSync(outPath, png);
    outputPaths.push(outPath);
  }

  return outputPaths;
}

/**
 * Composites an opaque black rectangle over the fractional region described by `mask`
 * (fractions of the page's width/height) and writes the result to outPath.
 * Used on page 1 before any cloud upload, to keep the handwritten student name local.
 */
export async function applyNameMask(
  pngPath: string,
  mask: NameMask,
  outPath: string
): Promise<void> {
  const image = sharp(pngPath);
  const metadata = await image.metadata();
  const width = metadata.width;
  const height = metadata.height;
  if (!width || !height) {
    throw new Error(`applyNameMask: could not read image dimensions for ${pngPath}`);
  }

  const rectLeft = Math.round(mask.x * width);
  const rectTop = Math.round(mask.y * height);
  const rectWidth = Math.max(1, Math.round(mask.w * width));
  const rectHeight = Math.max(1, Math.round(mask.h * height));

  const blackRect = await sharp({
    create: {
      width: rectWidth,
      height: rectHeight,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: 1 },
    },
  })
    .png()
    .toBuffer();

  await image
    .composite([{ input: blackRect, left: rectLeft, top: rectTop }])
    .png()
    .toFile(outPath);
}

/** A closer look renders at twice the resolution the pages are kept at. */
const CLOSE_DPI = 300;

/**
 * Cuts one area out of a page, enlarged, for a second look at handwriting the
 * first reading could not make out (lib/pipeline/reread.ts).
 *
 * `rect` is in fractions of the page. With `pdfPath` the page is drawn again from
 * the PDF at 300 DPI, so the cut-out carries detail the stored 150 DPI page does
 * not; any `masks` for the page are blacked out on that drawing BEFORE the area is
 * cut, exactly as on the stored page. Without `pdfPath` the area is cut from
 * `pngPath` (the page as it was sent, mask included) and doubled in size.
 */
export async function cropPageRegion(opts: {
  pngPath: string;
  rect: { left: number; top: number; width: number; height: number };
  outPath: string;
  pdfPath?: string | null;
  pageNumber?: number;
  masks?: NameMask[];
}): Promise<void> {
  const { pngPath, rect, outPath, pdfPath, pageNumber, masks = [] } = opts;
  let source: Buffer | string = pngPath;
  let enlarge = 2;
  if (pdfPath && pageNumber) {
    const doc = mupdf.Document.openDocument(pdfPath) as mupdf.PDFDocument;
    const page = doc.loadPage(pageNumber - 1);
    const scale = CLOSE_DPI / POINTS_PER_INCH;
    const pixmap = page.toPixmap(mupdf.Matrix.scale(scale, scale), mupdf.ColorSpace.DeviceRGB, false);
    let image = sharp(Buffer.from(pixmap.asPNG()));
    const meta = await image.metadata();
    const fullW = meta.width ?? 0;
    const fullH = meta.height ?? 0;
    if (!fullW || !fullH) throw new Error("cropPageRegion: could not draw the page");
    if (masks.length > 0) {
      const overlays = masks.map((m) => ({
        input: {
          create: {
            width: Math.max(1, Math.min(fullW, Math.round(m.w * fullW))),
            height: Math.max(1, Math.min(fullH, Math.round(m.h * fullH))),
            channels: 4 as const,
            background: { r: 0, g: 0, b: 0, alpha: 1 },
          },
        },
        left: Math.max(0, Math.round(m.x * fullW)),
        top: Math.max(0, Math.round(m.y * fullH)),
      }));
      image = sharp(await image.composite(overlays).png().toBuffer());
    }
    source = await image.png().toBuffer();
    enlarge = 1;
  }
  const base = sharp(source);
  const meta = await base.metadata();
  const w = meta.width ?? 0;
  const h = meta.height ?? 0;
  if (!w || !h) throw new Error("cropPageRegion: could not read the page image");
  const left = Math.max(0, Math.min(w - 1, Math.round(rect.left * w)));
  const top = Math.max(0, Math.min(h - 1, Math.round(rect.top * h)));
  const width = Math.max(1, Math.min(w - left, Math.round(rect.width * w)));
  const height = Math.max(1, Math.min(h - top, Math.round(rect.height * h)));
  const dir = path.dirname(outPath);
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  let cut = base.extract({ left, top, width, height });
  if (enlarge !== 1) cut = cut.resize({ width: width * enlarge, kernel: "lanczos3" });
  await cut.png().toFile(outPath);
}

/**
 * Whether a page image has nothing on it: no print, no writing — the empty last
 * side of a booklet. Such a page is not sent to be read; each page sent is one
 * more image for the reader to go through. Deliberately strict: a page with a
 * single printed line, a page number or a few pen strokes is NOT blank, and when
 * the image cannot be measured the page counts as having something on it.
 */
export async function pageIsBlank(pngPath: string): Promise<boolean> {
  try {
    const { data } = await sharp(pngPath).greyscale().resize({ width: 400 }).raw().toBuffer({ resolveWithObject: true });
    let dark = 0;
    for (let i = 0; i < data.length; i++) if (data[i] < 150) dark++;
    return dark / data.length < 0.0004;
  } catch {
    return false;
  }
}
