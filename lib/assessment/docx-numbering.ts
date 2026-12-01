// Word's automatic list numbering as plain text, so a .docx read for its text keeps
// its question numbers. No "server-only" import, for the same reason as docx-math.ts.
//
// The Word reader (mammoth) gives a paragraph's own words only. A question paper or a
// markscheme numbered with Word's numbering button ("1.", "(a)", "(i)") came through
// with every number gone, so a markscheme of answers only could not be matched to its
// questions at all. Each numbered paragraph gets its label written in front of it here,
// as Word would show it, before the reader sees the file.
import JSZip from "jszip";
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";

const W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";

type El = {
  localName: string | null;
  namespaceURI: string | null;
  childNodes: ArrayLike<El>;
  firstChild: El | null;
  nodeType: number;
  getAttributeNS(ns: string, name: string): string | null;
  insertBefore(a: unknown, b: unknown): void;
  appendChild(a: unknown): void;
  setAttribute(name: string, value: string): void;
};
type Doc = { getElementsByTagNameNS(ns: string, name: string): ArrayLike<El>; createElementNS(ns: string, name: string): El; createTextNode(t: string): unknown };

const kids = (el: El, name: string): El[] =>
  Array.from(el.childNodes).filter((c) => c.nodeType === 1 && c.namespaceURI === W_NS && c.localName === name);
const kid = (el: El, name: string): El | undefined => kids(el, name)[0];
const val = (el: El | undefined): string | null => (el ? el.getAttributeNS(W_NS, "val") : null);

type Level = { fmt: string; text: string; start: number };

function roman(n: number): string {
  const table: [number, string][] = [
    [1000, "m"], [900, "cm"], [500, "d"], [400, "cd"], [100, "c"], [90, "xc"],
    [50, "l"], [40, "xl"], [10, "x"], [9, "ix"], [5, "v"], [4, "iv"], [1, "i"],
  ];
  let out = "";
  for (const [v, s] of table) while (n >= v) { out += s; n -= v; }
  return out;
}

function letters(n: number): string {
  let out = "";
  while (n > 0) { n -= 1; out = String.fromCharCode(97 + (n % 26)) + out; n = Math.floor(n / 26); }
  return out;
}

/** One counter as its level's format shows it: 3 -> "3", "c", "iii", "C", "III". */
export function formatCounter(n: number, fmt: string): string {
  switch (fmt) {
    case "lowerLetter": return letters(n);
    case "upperLetter": return letters(n).toUpperCase();
    case "lowerRoman": return roman(n);
    case "upperRoman": return roman(n).toUpperCase();
    case "decimalZero": return n < 10 ? `0${n}` : String(n);
    default: return String(n);
  }
}

/** The label a paragraph shows: "%1." with counters [3] -> "3.", "(%2)" with [3, 2] -> "(b)". */
export function labelFor(levelText: string, counters: number[], levels: Level[]): string {
  return levelText.replace(/%([1-9])/g, (_, d: string) => {
    const i = Number(d) - 1;
    return formatCounter(counters[i] ?? levels[i]?.start ?? 1, levels[i]?.fmt ?? "decimal");
  });
}

export async function inlineDocxNumbering(docx: Buffer): Promise<Buffer> {
  const zip = await JSZip.loadAsync(docx);
  const docPart = zip.file("word/document.xml");
  const numPart = zip.file("word/numbering.xml");
  if (!docPart || !numPart) return docx;
  const xml = await docPart.async("string");
  if (!xml.includes("numPr")) return docx;

  const numbering = new DOMParser().parseFromString(await numPart.async("string"), "text/xml") as unknown as Doc;
  const abstracts = new Map<string, Level[]>();
  for (const a of Array.from(numbering.getElementsByTagNameNS(W_NS, "abstractNum"))) {
    const levels: Level[] = [];
    for (const lvl of kids(a, "lvl")) {
      const i = Number(lvl.getAttributeNS(W_NS, "ilvl") ?? "0");
      levels[i] = {
        fmt: val(kid(lvl, "numFmt")) ?? "decimal",
        text: val(kid(lvl, "lvlText")) ?? "",
        start: Number(val(kid(lvl, "start")) ?? "1") || 1,
      };
    }
    abstracts.set(a.getAttributeNS(W_NS, "abstractNumId") ?? "", levels);
  }
  // A list instance points at its definition; a restart override starts it afresh.
  const nums = new Map<string, { abstract: string; restart: Map<number, number> }>();
  for (const n of Array.from(numbering.getElementsByTagNameNS(W_NS, "num"))) {
    const restart = new Map<number, number>();
    for (const o of kids(n, "lvlOverride")) {
      const s = val(kid(o, "startOverride"));
      if (s !== null) restart.set(Number(o.getAttributeNS(W_NS, "ilvl") ?? "0"), Number(s));
    }
    nums.set(n.getAttributeNS(W_NS, "numId") ?? "", { abstract: val(kid(n, "abstractNumId")) ?? "", restart });
  }

  const doc = new DOMParser().parseFromString(xml, "text/xml") as unknown as Doc;
  // Counting runs per list definition, as Word does; a list with a restart begins again the first time it is used.
  const counters = new Map<string, number[]>();
  const restarted = new Set<string>();
  for (const p of Array.from(doc.getElementsByTagNameNS(W_NS, "p"))) {
    const pPr = kid(p, "pPr");
    const numPr = pPr ? kid(pPr, "numPr") : undefined;
    if (!numPr) continue;
    const numId = val(kid(numPr, "numId"));
    const ilvl = Number(val(kid(numPr, "ilvl")) ?? "0");
    if (!numId || numId === "0") continue;
    const num = nums.get(numId);
    const levels = num ? abstracts.get(num.abstract) : undefined;
    const level = levels?.[ilvl];
    if (!num || !levels || !level || level.fmt === "none") continue;

    const key = num.abstract;
    let c = counters.get(key) ?? [];
    if (num.restart.size > 0 && !restarted.has(numId)) {
      restarted.add(numId);
      c = [];
      for (const [i, s] of num.restart) c[i] = s - 1;
    }
    c[ilvl] = (c[ilvl] ?? (levels[ilvl]?.start ?? 1) - 1) + 1;
    c.length = ilvl + 1; // a deeper level starts again under a new item
    counters.set(key, c);

    const label = level.fmt === "bullet" ? "•" : labelFor(level.text, c, levels);
    if (!label.trim()) continue;
    const run = doc.createElementNS(W_NS, "w:r");
    const t = doc.createElementNS(W_NS, "w:t");
    t.setAttribute("xml:space", "preserve");
    t.appendChild(doc.createTextNode(`${label} `));
    run.appendChild(t);
    const after = pPr ? (Array.from(p.childNodes).find((n) => n !== pPr && n.nodeType === 1) ?? null) : p.firstChild;
    p.insertBefore(run, after);
  }

  zip.file("word/document.xml", new XMLSerializer().serializeToString(doc as unknown as Node));
  return zip.generateAsync({ type: "nodebuffer" });
}
