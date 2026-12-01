// The pictures in a document, for an AI reading that would otherwise see its text only.
// No "server-only" import, for the same reason as extract-text.ts: scripts run it.
//
// A markscheme often answers in a picture: a completed tree diagram, a sketch of a
// normal curve, a graph. Read as text, those parts came through empty. Here a Word
// file's pictures are saved one by one, with a "[figure N]" marker left in the text
// where each sat, and a PDF's pages are rendered whole (a diagram drawn in lines is
// not a picture inside the PDF, so only the page image is sure to carry it).
import fs from "node:fs";
import path from "node:path";
import JSZip from "jszip";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";

const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const A_NS = "http://schemas.openxmlformats.org/drawingml/2006/main";
const R_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PICTURE = /\.(png|jpe?g|gif)$/i;

/** At most this many pictures or pages go with one reading. */
export const MAX_FIGURES = 20;

type N = {
  localName: string | null;
  namespaceURI: string | null;
  parentNode: N | null;
  nodeType: number;
  getAttributeNS(ns: string, name: string): string | null;
  getElementsByTagNameNS(ns: string, name: string): ArrayLike<N>;
  replaceChild(a: unknown, b: unknown): void;
  appendChild(a: unknown): void;
  setAttribute(name: string, value: string): void;
};
type D = N & { createElementNS(ns: string, name: string): N; createTextNode(t: string): unknown };

/**
 * Saves a .docx's pictures into outDir as figure-1.png, figure-2.jpg …, in reading order, and
 * returns the file with a "[figure N]" marker where each picture was. Formats the AI cannot
 * read (Windows metafiles) are left out, marker and all.
 */
export async function extractDocxFigures(docx: Buffer, outDir: string): Promise<{ docx: Buffer; figures: string[] }> {
  const zip = await JSZip.loadAsync(docx);
  const part = zip.file("word/document.xml");
  const rels = zip.file("word/_rels/document.xml.rels");
  if (!part || !rels) return { docx, figures: [] };
  const xml = await part.async("string");
  if (!xml.includes("drawing")) return { docx, figures: [] };

  const targets = new Map<string, string>();
  for (const m of (await rels.async("string")).matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /\bId="([^"]+)"/.exec(m[0])?.[1];
    const target = /\bTarget="([^"]+)"/.exec(m[0])?.[1];
    if (id && target) targets.set(id, target);
  }

  const doc = new DOMParser().parseFromString(xml, "text/xml") as unknown as D;
  const figures: string[] = [];
  for (const drawing of Array.from(doc.getElementsByTagNameNS(W_NS, "drawing"))) {
    if (figures.length >= MAX_FIGURES) break;
    const blip = drawing.getElementsByTagNameNS(A_NS, "blip")[0];
    const id = blip?.getAttributeNS(R_NS, "embed");
    const target = id ? targets.get(id) : undefined;
    if (!target || !PICTURE.test(target)) continue;
    const media = zip.file(path.posix.join("word", target.replace(/^\/?word\//, "")));
    if (!media) continue;
    fs.mkdirSync(outDir, { recursive: true });
    const file = path.join(outDir, `figure-${figures.length + 1}${path.extname(target).toLowerCase()}`);
    fs.writeFileSync(file, await media.async("nodebuffer"));
    figures.push(file);

    // The marker replaces the picture inside its run, so it reads where the picture stood.
    const t = doc.createElementNS(W_NS, "w:t");
    t.setAttribute("xml:space", "preserve");
    t.appendChild(doc.createTextNode(` [figure ${figures.length}] `));
    drawing.parentNode?.replaceChild(t, drawing);
  }
  if (figures.length === 0) return { docx, figures };
  zip.file("word/document.xml", new XMLSerializer().serializeToString(doc as unknown as Node));
  return { docx: await zip.generateAsync({ type: "nodebuffer" }), figures };
}
