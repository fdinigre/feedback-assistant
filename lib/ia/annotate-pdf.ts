// Builds the annotated copy of a student's IA draft, 100% locally (mupdf):
// colour-coded highlights on the student's own PDF, a numbered marker in the
// margin beside each one, and summary pages appended at the END (so the paper's
// own page numbers, which the comments refer to, stay the same).
//
// Two versions:
//  - teacher: everything — levels, rubric item ids and statuses, the math
//    check's correct values, gaps and suggested fixes.
//  - student: the paper with only the highlights that carry something to fix
//    (issues, "partly" checklist items, math findings) — evidence that merely supports a level stays on the teacher
//    copy. Each note is read by hovering its highlight, so no pages are added.
//    No rubric item ids, and for mathematics only the note that points at the
//    problem — never the correction (IB: teachers indicate errors but must not
//    correct them, and must not edit the draft).
//  - student-feedback: a separate document, not the paper — the colour key, the
//    level per criterion with the written feedback, and the overall comment. The
//    teacher's raw notes (per criterion, per checklist item) are inputs to the
//    written feedback and are never printed for the student.
//
// Pure apart from mupdf (no DB, no "server-only"); the route gathers the data.

import * as mupdf from "mupdf";
import { indexPdfText, locateQuote, type PageText, type Quad } from "@/lib/ia/pdf-text";
import type { RubricCriterion } from "@/lib/ia/rubric-items";
import { CATEGORY_STYLE, type TargetCategory } from "@/lib/ia/feedback-targets";
import { feedbackMathState, MATH_STATE_TEXT } from "@/lib/ia/feedback-state";
import type { IaChecklistStatus, IaDraftFeedback } from "@/lib/types";

export type AnnotatedVersion = "teacher" | "student" | "student-feedback";
type Category = TargetCategory;

export { CATEGORY_STYLE };

const MAX_BY: Record<string, number> = { A: 4, B: 4, C: 3, D: 3, E: 6 };

/** Another subject's IA, for names, maxima and total; left out for the maths exploration. */
export type PdfScheme = { criteria: { key: string; name: string; max: number }[]; total: number };

function schemeHelpers(scheme?: PdfScheme) {
  return {
    nameOf: (k: string) => scheme?.criteria.find((c) => c.key === k)?.name ?? CATEGORY_STYLE[k as Category]?.name ?? k,
    maxOf: (k: string) => (scheme ? scheme.criteria.find((c) => c.key === k)?.max ?? 0 : MAX_BY[k] ?? 0),
    total: scheme ? scheme.total : 20,
  };
}
const STATUS_WORD: Record<IaChecklistStatus, string> = { evident: "Evident", partly: "Partly", not_evident: "Not evident" };

/** One highlight and its note: a short heading (what kind of note) and the note itself. */
type Mark = {
  category: Category;
  quote: string;
  location: string;
  heading: string;
  comment: string;
  /** A box the teacher drew on a page (fractions of the page), placed as it is. */
  box?: { page: number; box: [number, number, number, number] };
};
export type PlacedComment = Mark & { n: number; page: number | null; approx: boolean };

/** A reason that slipped in a level or mark is kept off the student copy. */
const LEVEL_TALK = /\b(level|band|mark)s?\s*\d|\b\d\s*\/\s*(3|4|6|20)\b/i;

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** The marks each version shows, in reading order of the criteria. */
export function collectMarks(
  fb: IaDraftFeedback,
  rubric: RubricCriterion[],
  version: AnnotatedVersion,
  scheme?: PdfScheme
): Mark[] {
  const { nameOf, maxOf } = schemeHelpers(scheme);
  const teacher = version === "teacher";
  const marks: Mark[] = [];
  const itemText = new Map<string, string>();
  for (const c of rubric) for (const b of c.bands) for (const i of b.items) itemText.set(i.id, i.text);

  for (const c of fb.criteria) {
    const cat = c.criterion as Category;
    const max = maxOf(c.criterion);
    const name = nameOf(c.criterion);
    for (const e of c.evidence ?? []) {
      if (!e.quote?.trim() || e.removed) continue;
      if (!teacher && e.kind !== "issue") continue; // the student copy only highlights what needs fixing
      const why = e.why?.trim() ?? "";
      marks.push({
        category: cat,
        quote: e.quote,
        location: e.location,
        heading: teacher ? `${c.criterion} · ${name} · evidence for ${c.level}/${max}` : name,
        comment: teacher
          ? why || "No reason was recorded with this feedback — regenerate it to get one."
          : LEVEL_TALK.test(why) ? "" : why,
      });
    }
    // The teacher's own highlights: all of them on her copy, the ones to fix on the student's.
    for (const h of c.ownHighlights ?? []) {
      if (!h.comment?.trim() && !h.quote?.trim() && !h.box) continue;
      if (!teacher && h.kind !== "issue") continue;
      marks.push({
        category: cat,
        quote: h.box ? "" : h.quote ?? "",
        location: h.location ?? (h.page ? `p. ${h.page}` : ""),
        heading: teacher ? `${c.criterion} · ${name} · your note · ${h.kind === "issue" ? "to fix" : "strength"}` : name,
        comment: h.comment ?? "",
        ...(h.box && h.page ? { box: { page: h.page, box: h.box } } : {}),
      });
    }
    for (const m of c.checklist ?? []) {
      const status = m.teacherStatus ?? m.status ?? "not_evident";
      if (status === "not_evident") continue;
      const text = itemText.get(m.id);
      if (!text) continue;
      const own = teacher ? m.comment?.trim() : ""; // the teacher's raw note never reaches the student
      if (!m.quote?.trim() && !own) continue; // nothing to point at and nothing said: summary only
      if (!teacher && status === "evident") continue; // fully met: not feedback
      // On the student's copy a "partly" item needs a reason saying what is missing; the
      // rubric statement alone gives the student nothing to act on.
      if (!teacher && (!m.why?.trim() || LEVEL_TALK.test(m.why))) continue;
      marks.push({
        category: cat,
        quote: m.quote ?? "",
        location: m.location ?? "",
        heading: teacher
          ? `${m.id} · ${STATUS_WORD[status]}${m.teacherStatus ? " (set by you)" : ""}`
          : `${name}${status === "partly" ? " · partly" : ""}`,
        comment: `${text}${
          m.why?.trim() && (teacher || !LEVEL_TALK.test(m.why)) ? ` — ${m.why.trim()}` : ""
        }${own ? ` Your comment: ${own}` : ""}`,
      });
    }
  }
  for (const f of fb.mathCheck?.findings ?? []) {
    if (f.dismissed) continue;
    marks.push({
      category: "M",
      quote: f.quote,
      location: f.location,
      heading: teacher ? `Math · ${f.severity} · ${f.kind}` : "Check the mathematics",
      comment: teacher ? `${f.teacherNote} Student sees: “${f.studentNote}”` : f.studentNote,
    });
  }
  return marks.filter((m) => m.heading.trim() || m.comment.trim());
}

/**
 * The marker in the margin beside a highlight. The teacher copy gets the comment's
 * number (it matches the list at the end); both copies get a sticky note carrying
 * the comment itself, because viewers differ in how they show a highlight's note:
 * Chrome and Acrobat show it on hover, while macOS Preview only shows notes that
 * are sticky-note annotations or have a popup — a click opens it there.
 */
function marginMarker(
  page: mupdf.PDFPage,
  quad: Quad,
  n: number,
  rgb: [number, number, number],
  contents: string,
  author: string,
  withNumber: boolean
): void {
  const [, , pageW] = page.getBounds();
  const top = Math.min(quad[1], quad[3]);
  if (withNumber) {
    const num = page.createAnnotation("FreeText");
    num.setRect([pageW - 40, top - 1, pageW - 20, top + 11]);
    num.setContents(String(n));
    num.setDefaultAppearance("Helv", 8, [0, 0, 0]);
    num.setColor(rgb); // for FreeText, the colour is the box background
    num.setBorderWidth(0);
    num.update();
  }
  const note = page.createAnnotation("Text");
  note.setRect(withNumber ? [pageW - 18, top - 2, pageW - 2, top + 14] : [pageW - 34, top - 3, pageW - 14, top + 17]);
  note.setIcon("Comment");
  note.setColor(rgb);
  note.setContents(contents);
  note.setAuthor(author);
  note.setCreationDate(new Date());
  note.setPopup([pageW - 260, top, pageW - 20, top + 120]);
  note.setIsOpen(false);
  note.update();
  // Without an appearance stream every viewer draws its own note icon; with the one
  // mupdf generates, macOS Preview draws nothing at all, so the note cannot be clicked.
  note.getObject().delete("AP");
}

/** The teacher copy's math section: what was checked (one line each) and what could not be. */
function mathSection(m: NonNullable<IaDraftFeedback["mathCheck"]>): string {
  const checked = m.checked ?? [];
  return (
    `<h2>Math check</h2>${m.checkedSummary && checked.length ? `<p>${esc(m.checkedSummary)}</p>` : ""}` +
    (checked.length
      ? `<p class="lab">Checked and found correct</p><ul>${checked.map((c) => `<li><b>${esc(c.location)}</b> — ${esc(c.what)}</li>`).join("")}</ul>`
      : m.checkedSummary
        ? m.checkedSummary.split(/\s(?=pp?\.\s*\d+(?:\s*-\s*\d+)?:)/).map((t) => `<p>${esc(t.trim())}</p>`).join("")
        : "") +
    (m.uncheckable.length ? `<p class="lab">Could not verify</p><ul>${m.uncheckable.map((u) => `<li>${esc(u)}</li>`).join("")}</ul>` : "")
  );
}

function summaryHtml(args: {
  fb: IaDraftFeedback;
  version: AnnotatedVersion;
  studentName: string;
  comments: PlacedComment[];
  hadPdf: boolean;
  scheme?: PdfScheme;
}): string {
  const { fb, version, studentName, comments, hadPdf, scheme } = args;
  const { nameOf, maxOf, total: outOf } = schemeHelpers(scheme);
  const teacher = version === "teacher";
  const swatch = (c: Category) =>
    `<span style="background:${CATEGORY_STYLE[c].hex};padding:0 6px;border:1px solid #888">&nbsp;</span>`;
  const parts: string[] = [];
  parts.push(`<h1>IA draft feedback${teacher ? " — teacher copy" : ""}</h1><p class="sub">${esc(studentName)}</p>`);
  if (version === "student-feedback" && !fb.criteria.some((c) => c.studentFeedback?.trim()))
    parts.push(`<p class="warn">The written feedback per criterion has not been written yet — use “Write student feedback” on the IA page, then download this again.</p>`);
  const colourKey = `<p class="key">${(Object.keys(CATEGORY_STYLE) as Category[])
    .filter((c) => !scheme || scheme.criteria.some((x) => x.key === c))
    .map((c) => `${swatch(c)} ${esc(nameOf(c))}`)
    .join(" &nbsp; ")}</p>`;
  if (!teacher) parts.push(`<p class="sub">The highlights on your draft use these colours — click a highlight or the note icon beside it (or hover, in some viewers) to read its note:</p>${colourKey}`);
  const mathState = feedbackMathState(fb, undefined, !scheme);
  if (teacher && mathState !== "ok") parts.push(`<p class="warn">${esc(MATH_STATE_TEXT[mathState])}</p>`);

  if (teacher && fb.criteria.length > 0) {
    const total = fb.criteria.reduce((s, c) => s + (c.level ?? 0), 0);
    parts.push(
      `<table><tr><th></th><th>Criterion</th><th>Level</th></tr>${fb.criteria
        .map((c) => `<tr><td>${swatch(c.criterion as Category)}</td><td>${c.criterion} · ${esc(nameOf(c.criterion))}</td><td>${c.level} / ${maxOf(c.criterion)}</td></tr>`)
        .join("")}<tr><td></td><td><b>Total</b></td><td><b>${total} / ${outOf}</b></td></tr></table>`
    );
    if (fb.summary?.trim()) parts.push(`<h2>Summary</h2><p>${esc(fb.summary)}</p>`);
    for (const c of fb.criteria) {
      const list = (label: string, xs: string[]) =>
        xs.filter((x) => x.trim()).length ? `<p class="lab">${label}</p><ul>${xs.filter((x) => x.trim()).map((x) => `<li>${esc(x)}</li>`).join("")}</ul>` : "";
      parts.push(
        `<div class="crit" style="border-color:${CATEGORY_STYLE[c.criterion as Category].hex}"><h3>${c.criterion} · ${esc(nameOf(c.criterion))} — ${c.level}/${maxOf(c.criterion)}</h3>${
          c.teacherComment?.trim() ? `<p><b>Your comment:</b> ${esc(c.teacherComment)}</p>` : ""
        }${list("Strengths", c.strengths)}${list("To reach the next band", c.gaps)}${list("Suggested fixes (not for the student)", c.suggestions)}${
          c.studentFeedback?.trim() ? `<p class="lab">What the student reads</p><p class="q">${esc(c.studentFeedback)}</p>` : ""
        }</div>`
      );
    }
    if (fb.mathCheck) parts.push(mathSection(fb.mathCheck));
  } else if (teacher) {
    parts.push(`<p class="sub">Only the math check has run; the criteria come with the draft feedback.</p>`);
    if (fb.mathCheck) parts.push(mathSection(fb.mathCheck));
  } else if (fb.criteria.length > 0) {
    const total = fb.criteria.reduce((s, c) => s + (c.level ?? 0), 0);
    parts.push(
      `<h2>Where the draft stands</h2><table><tr><th></th><th>Criterion</th><th>Level</th></tr>${fb.criteria
        .map((c) => `<tr><td>${swatch(c.criterion as Category)}</td><td>${c.criterion} · ${esc(nameOf(c.criterion))}</td><td>${c.level} / ${maxOf(c.criterion)}</td></tr>`)
        .join("")}<tr><td></td><td><b>Total</b></td><td><b>${total} / ${outOf}</b></td></tr></table>` +
        `<p class="sub">These are the levels the draft earns as it is now. The feedback below says why, and what is incorrect, missing or could be improved before the final version.</p>`
    );
    const paras = (t: string) => t.split(/\n{2,}|\n(?=\S)/).map((x) => x.trim()).filter(Boolean).map((x) => `<p>${esc(x)}</p>`).join("");
    for (const c of fb.criteria) {
      // Only the written feedback reaches the student. The teacher's own notes on a
      // criterion or a checklist item are material for writing it, never shown raw.
      const text = c.studentFeedback?.trim() ?? "";
      parts.push(
        `<div class="crit" style="border-color:${CATEGORY_STYLE[c.criterion as Category].hex}"><h3>${c.criterion} · ${esc(nameOf(c.criterion))} — ${c.level}/${maxOf(c.criterion)}</h3>${
          text ? paras(text) : `<p class="sub">No written feedback for this criterion yet.</p>`
        }</div>`
      );
    }
    if (fb.toddleComment?.trim()) parts.push(`<h2>Overall</h2><p>${esc(fb.toddleComment)}</p>`);
  } else if (fb.toddleComment?.trim()) {
    parts.push(`<h2>Overall</h2><p>${esc(fb.toddleComment)}</p>`);
  }

  if (teacher) parts.push(`<h2>Colour key</h2>${colourKey}`);

  // One block per comment, its criterion's colour down the left edge. Plain blocks,
  // not a table: the PDF's HTML layout gets narrow table columns wrong.
  const block = (c: PlacedComment, withNumber: boolean) =>
    `<div class="cm" style="border-color:${CATEGORY_STYLE[c.category].hex}">` +
    `<p class="hd">${withNumber ? `<b>${c.n}</b> &nbsp;` : ""}${esc(c.heading)}${!withNumber && c.location ? ` <span class="sub">· ${esc(c.location)}</span>` : ""}</p>` +
    (c.comment.trim() ? `<p>${esc(c.comment)}</p>` : "") +
    (teacher && c.quote.trim() ? `<p class="q">“${esc(c.quote)}”${c.approx ? " (highlight placed on part of the quote)" : ""}</p>` : "") +
    (!teacher && !withNumber && c.quote.trim() ? `<p class="q">“${esc(c.quote)}”</p>` : "") +
    `</div>`;

  const placed = version === "student-feedback" ? [] : comments.filter((c) => c.page != null);
  const unplaced = version === "student-feedback" ? [] : comments.filter((c) => c.page == null);
  if (placed.length) {
    parts.push(
      `<h2>${teacher ? "Comments on the pages" : "Things to fix, by page"}</h2><p class="sub">Each number matches the marker in the margin beside a highlight${
        teacher ? "" : "; the colour says which criterion it belongs to"
      }.</p>`
    );
    const pageNums = [...new Set(placed.map((c) => c.page as number))].sort((a, b) => a - b);
    for (const pg of pageNums) {
      parts.push(`<h3 class="pg">Page ${pg}</h3>`);
      parts.push(placed.filter((c) => c.page === pg).sort((a, b) => a.n - b.n).map((c) => block(c, true)).join(""));
    }
  }
  if (unplaced.length) {
    parts.push(
      `<h2>${hadPdf ? "Comments that could not be placed on a page" : "Comments"}</h2>${
        hadPdf ? `<p class="sub">The quoted text could not be found in the PDF (for example, it sits inside an equation or a picture).</p>` : ""
      }${unplaced.map((c) => block(c, false)).join("")}`
    );
  }

  return `<html><head><style>
body{font-family:sans-serif;font-size:9.5pt;color:#1e293b}
h1{font-size:16pt;margin:0 0 2pt 0}h2{font-size:12pt;margin:12pt 0 4pt 0}h3{font-size:10.5pt;margin:0 0 3pt 0}
.sub{color:#64748b;font-size:8.5pt}.key{margin:2pt 0 8pt 0}.lab{font-weight:bold;margin:4pt 0 0 0}
table{border-collapse:collapse;width:100%}td,th{border:1px solid #cbd5e1;padding:3pt;vertical-align:top;text-align:left}
.cm{border-left:5px solid #999;padding:2pt 0 2pt 7pt;margin:0 0 6pt 0}.cm p{margin:0 0 1pt 0}
.hd{font-weight:bold;font-size:9pt}.q{color:#475569;font-style:italic;font-size:8.5pt}
h3.pg{margin:9pt 0 4pt 0;color:#334155}
.warn{border-left:5px solid #d97706;padding:3pt 0 3pt 8pt;color:#92400e;margin:6pt 0}
.crit{border-left:5px solid #999;padding:3pt 0 3pt 8pt;margin:6pt 0}ul{margin:2pt 0 2pt 14pt;padding:0}
</style></head><body>${parts.join("\n")}</body></html>`;
}

function htmlToPdf(html: string, width: number, height: number): mupdf.PDFDocument {
  const doc = mupdf.Document.openDocument(Buffer.from(html, "utf-8"), "text/html");
  doc.layout(width - 2 * 48, height - 2 * 48, 10);
  const out = new mupdf.Buffer();
  const w = new mupdf.DocumentWriter(out, "pdf", "");
  for (let i = 0; i < doc.countPages(); i++) {
    const p = doc.loadPage(i);
    const dev = w.beginPage([0, 0, width, height]);
    p.run(dev, mupdf.Matrix.translate(48, 48));
    w.endPage();
  }
  w.close();
  return mupdf.Document.openDocument(out.asUint8Array(), "application/pdf").asPDF()!;
}

/**
 * The annotated copy. `pdfBytes` is the student's original PDF, or null for a Word
 * draft — then the result is the summary pages alone, every comment listed with its
 * location.
 */
export function buildAnnotatedPdf(args: {
  pdfBytes: Uint8Array | null;
  feedback: IaDraftFeedback;
  rubric: RubricCriterion[];
  version: AnnotatedVersion;
  studentName: string;
  scheme?: PdfScheme;
}): { bytes: Buffer; comments: PlacedComment[] } {
  const { pdfBytes, feedback, rubric, version, studentName, scheme } = args;
  // The student's feedback document stands alone: no paper, no highlights.
  const marks = version === "student-feedback" ? [] : collectMarks(feedback, rubric, version, scheme);
  const doc = pdfBytes && version !== "student-feedback" ? mupdf.Document.openDocument(pdfBytes, "application/pdf").asPDF() : null;
  const pages: PageText[] = doc ? indexPdfText(doc) : [];
  const comments: PlacedComment[] = [];
  let n = 0;

  for (const m of marks) {
    // A drawn box becomes the one quad that covers it, on its page.
    let hit: { page: number; quads: Quad[]; exact: boolean } | null = null;
    if (doc && m.box && m.box.page >= 1 && m.box.page <= doc.countPages()) {
      const [x0, y0, x1, y1] = doc.loadPage(m.box.page - 1).getBounds();
      const [l, t, r, b] = m.box.box;
      const X = (f: number) => x0 + f * (x1 - x0);
      const Y = (f: number) => y0 + f * (y1 - y0);
      hit = { page: m.box.page, quads: [[X(l), Y(t), X(r), Y(t), X(l), Y(b), X(r), Y(b)] as Quad], exact: true };
    } else if (doc && m.quote.trim()) {
      hit = locateQuote(pages, m.quote, m.location);
    }
    if (!hit || !doc || hit.quads.length === 0) {
      comments.push({ ...m, n: 0, page: null, approx: false });
      continue;
    }
    n++;
    const page = doc.loadPage(hit.page - 1) as mupdf.PDFPage;
    const style = CATEGORY_STYLE[m.category];
    // A drawn box is a tinted rectangle. As a text highlight, a tall area was drawn with
    // ends rounded to its height, spilling far past the page, and a viewer then opened
    // its note off the page's edge.
    let annot: mupdf.PDFAnnotation;
    if (m.box) {
      const q = hit.quads[0];
      annot = page.createAnnotation("Square");
      annot.setRect([Math.min(q[0], q[4]), Math.min(q[1], q[3]), Math.max(q[2], q[6]), Math.max(q[5], q[7])]);
      annot.setColor(style.rgb);
      annot.setInteriorColor(style.rgb);
      annot.setBorderWidth(1);
      annot.setOpacity(0.3);
    } else {
      annot = page.createAnnotation("Highlight");
      annot.setQuadPoints(hit.quads);
      annot.setColor(style.rgb);
      annot.setOpacity(m.category === "M" ? 0.45 : 0.4);
    }
    const author = version === "teacher" ? "Feedback Assistant (teacher copy)" : "Teacher feedback";
    const contents = version === "teacher"
      ? `${n}. ${m.heading}${m.comment.trim() ? ` — ${m.comment}` : ""}`
      : `${m.heading}${m.comment.trim() ? ` — ${m.comment}` : ""}`;
    annot.setContents(contents);
    annot.setAuthor(author);
    annot.setCreationDate(new Date());
    // A popup is what lets Preview (and others) open the highlight's note on click.
    const top = Math.min(hit.quads[0][1], hit.quads[0][3]);
    const [, , pageW] = page.getBounds();
    annot.setPopup([pageW - 260, top, pageW - 20, top + 120]);
    annot.update();
    marginMarker(page, hit.quads[0], n, style.rgb, contents, author, version === "teacher");
    comments.push({ ...m, n, page: hit.page, approx: !hit.exact });
  }

  let w = 595;
  let h = 842;
  if (doc && doc.countPages() > 0) {
    const b = doc.loadPage(0).getBounds();
    w = b[2] - b[0];
    h = b[3] - b[1];
  }
  // The student's annotated paper carries nothing but the highlights (the written
  // feedback is its own document); a Word draft has no pages to highlight, so the
  // student then gets the comments listed instead.
  if (version === "student" && doc) {
    return { bytes: Buffer.from(doc.saveToBuffer("garbage,compress").asUint8Array()), comments };
  }
  const summary = htmlToPdf(summaryHtml({ fb: feedback, version, studentName, comments, hadPdf: !!doc, scheme }), w, h);
  const target = doc ?? new mupdf.PDFDocument();
  for (let i = 0; i < summary.countPages(); i++) target.graftPage(-1, summary, i);
  return { bytes: Buffer.from(target.saveToBuffer("garbage,compress").asUint8Array()), comments };
}
