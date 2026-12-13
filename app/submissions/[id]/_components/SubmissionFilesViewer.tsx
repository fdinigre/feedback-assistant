"use client";

import { useState } from "react";
import type { FileTab, SheetCell } from "@/lib/intake/file-tabs";
import { PageViewer, type PageDraw } from "./PageViewer";

function columnLetter(n: number): string {
  let s = "";
  for (let x = n; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
}

/**
 * The student's work for the review page. A plain scanned test looks exactly as
 * before; a project handed in as several files gets one tab per file.
 */
export function SubmissionFilesViewer({
  submissionId,
  pageCount,
  scratchPages,
  tabs,
  draw,
}: {
  submissionId: number;
  pageCount: number | null;
  scratchPages: number[] | null;
  tabs: FileTab[];
  /** Set while the teacher is drawing a box on a page; the file holding that page is shown. */
  draw?: PageDraw | null;
}) {
  const [active, setActive] = useState(tabs[0]?.key ?? "");
  if (tabs.length <= 1 && (tabs.length === 0 || tabs[0].kind === "pages")) {
    return <PageViewer submissionId={submissionId} pageCount={pageCount} scratchPages={scratchPages} draw={draw} />;
  }
  // A box is drawn on one page: show the file that page is in, whichever tab was open.
  const drawTab = draw ? tabs.find((t) => t.kind === "pages" && t.pages.includes(draw.page)) : undefined;
  const tab = drawTab ?? tabs.find((t) => t.key === active) ?? tabs[0];

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div role="tablist" className="flex shrink-0 flex-wrap gap-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            role="tab"
            type="button"
            aria-selected={t.key === tab.key}
            onClick={() => setActive(t.key)}
            title={t.label}
            className={`max-w-[16rem] truncate rounded-md border px-2.5 py-1 text-xs font-medium ${
              t.key === tab.key
                ? "border-slate-900 bg-slate-900 text-white"
                : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="min-h-0 flex-1">
        {tab.kind === "pages" && (
          <PageViewer
            key={tab.key}
            submissionId={submissionId}
            pageCount={pageCount}
            pages={tab.pages}
            scratchPages={scratchPages}
            draw={draw}
          />
        )}
        {tab.kind === "html" && (
          <div
            className="docx-preview h-full overflow-auto rounded-lg border border-slate-200 bg-white p-6 text-sm leading-relaxed text-slate-900 [&_h1]:mb-2 [&_h1]:text-xl [&_h1]:font-semibold [&_h2]:mb-2 [&_h2]:text-lg [&_h2]:font-semibold [&_img]:max-w-full [&_li]:ml-5 [&_ol]:list-decimal [&_p]:mb-2 [&_table]:my-2 [&_table]:border-collapse [&_td]:border [&_td]:border-slate-300 [&_td]:px-2 [&_td]:py-1 [&_ul]:list-disc"
            // Converted locally from the student's .docx; mammoth emits plain formatting tags only.
            dangerouslySetInnerHTML={{ __html: tab.html }}
          />
        )}
        {tab.kind === "sheet" && <SheetView key={tab.key} sheets={tab.sheets} />}
      </div>
    </div>
  );
}

function SheetView({ sheets }: { sheets: { name: string; rows: SheetCell[][] }[] }) {
  const [index, setIndex] = useState(0);
  const [formulas, setFormulas] = useState(false);
  const sheet = sheets[index];
  if (!sheet) return <p className="text-sm text-slate-500">This spreadsheet has no sheets.</p>;
  const cols = Math.max(0, ...sheet.rows.map((r) => r.length));

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2 text-xs">
        {sheets.length > 1 &&
          sheets.map((s, i) => (
            <button
              key={s.name}
              type="button"
              onClick={() => setIndex(i)}
              className={`rounded border px-2 py-0.5 ${i === index ? "border-slate-700 bg-slate-100 font-semibold" : "border-slate-300"}`}
            >
              {s.name}
            </button>
          ))}
        <label className="ml-auto flex items-center gap-1.5 text-slate-600">
          <input type="checkbox" checked={formulas} onChange={(e) => setFormulas(e.target.checked)} />
          Show formulas
        </label>
      </div>
      <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-slate-200 bg-white">
        <table className="border-collapse text-xs tabular-nums">
          <thead className="sticky top-0 bg-slate-100">
            <tr>
              <th className="border border-slate-200 px-2 py-1" />
              {Array.from({ length: cols }, (_, c) => (
                <th key={c} className="border border-slate-200 px-2 py-1 font-medium text-slate-500">
                  {columnLetter(c + 1)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((row, r) => (
              <tr key={r}>
                <th className="sticky left-0 border border-slate-200 bg-slate-100 px-2 py-1 font-medium text-slate-500">
                  {r + 1}
                </th>
                {Array.from({ length: cols }, (_, c) => {
                  const cell = row[c] ?? null;
                  return (
                    <td
                      key={c}
                      title={cell?.f ? `${cell.f} → ${cell.v}` : undefined}
                      className={`max-w-[14rem] truncate whitespace-nowrap border border-slate-200 px-2 py-1 ${
                        cell?.f ? (formulas ? "bg-sky-50 font-mono text-sky-900" : "bg-sky-50/40") : ""
                      }`}
                    >
                      {cell ? (formulas && cell.f ? cell.f : cell.v) : ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="shrink-0 text-xs text-slate-500">Tinted cells are calculated; hover one to see its formula.</p>
    </div>
  );
}
