"use client";

import { useEffect, useRef, useState } from "react";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 4;
const STEP = 0.25;

/** A box on a page, in fractions of its width and height. */
export type PageBox = { left: number; top: number; width: number; height: number };
/** One page a box may be drawn on, the box drawn so far, and where to report it. */
export type PageDraw = { page: number; rect: PageBox | null; onRect: (rect: PageBox) => void };

/**
 * Lies over one page so the teacher can drag a box around an answer. It reports
 * the box in fractions of the page, so zoom does not matter.
 */
function BoxOverlay({ rect, onRect }: { rect: PageBox | null; onRect: (rect: PageBox) => void }) {
  const [drag, setDrag] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const at = (e: React.PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    return {
      x: Math.max(0, Math.min(1, (e.clientX - box.left) / box.width)),
      y: Math.max(0, Math.min(1, (e.clientY - box.top) / box.height)),
    };
  };
  const shown: PageBox | null = drag
    ? {
        left: Math.min(drag.x0, drag.x1),
        top: Math.min(drag.y0, drag.y1),
        width: Math.abs(drag.x1 - drag.x0),
        height: Math.abs(drag.y1 - drag.y0),
      }
    : rect;
  return (
    <div
      className="absolute inset-0 cursor-crosshair touch-none rounded bg-blue-500/5 ring-2 ring-blue-500"
      title="Drag a box around the answer"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        const p = at(e);
        setDrag({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
      }}
      onPointerMove={(e) => {
        if (!drag) return;
        const p = at(e);
        setDrag({ ...drag, x1: p.x, y1: p.y });
      }}
      onPointerUp={() => {
        // A click, or a box too small to hold a line of writing, draws nothing.
        if (shown && drag && shown.width >= 0.02 && shown.height >= 0.02) onRect(shown);
        setDrag(null);
      }}
      onPointerCancel={() => setDrag(null)}
    >
      {shown && (
        <div
          className="absolute border-2 border-blue-600 bg-blue-400/20"
          style={{
            left: `${shown.left * 100}%`,
            top: `${shown.top * 100}%`,
            width: `${shown.width * 100}%`,
            height: `${shown.height * 100}%`,
          }}
        />
      )}
    </div>
  );
}

/**
 * Brings a page to the top of the scan's own scroller, and moves nothing else.
 * `scrollIntoView` also scrolled the window, so choosing a page pushed the whole
 * screen down and the page buttons out of sight.
 */
function showPage(scroller: HTMLDivElement | null, n: number) {
  const page = scroller?.querySelector(`[data-page="${n}"]`);
  if (!scroller || !page) return;
  if (scroller.scrollHeight <= scroller.clientHeight + 1) {
    // The scan is not scrolling inside its pane (a narrow window stacks the panes):
    // only then is the window the thing to move, and no further than it has to.
    page.scrollIntoView({ block: "nearest" });
    return;
  }
  scroller.scrollTop += page.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 8;
}

export function PageViewer({
  submissionId,
  pageCount,
  pages: onlyPages,
  scratchPages,
  draw,
}: {
  submissionId: number;
  pageCount: number | null;
  /** Show just these pages (one file of a project); all of them when omitted. */
  pages?: number[];
  scratchPages: number[] | null;
  /** Set while the teacher is drawing a box on a page (reading an answer from another page). */
  draw?: PageDraw | null;
}) {
  const [zoom, setZoom] = useState(1);
  const scrollRef = useRef<HTMLDivElement>(null);

  // Bring the page to draw on into view when drawing starts or moves to another page.
  const drawPage = draw?.page ?? null;
  useEffect(() => {
    if (drawPage !== null) showPage(scrollRef.current, drawPage);
  }, [drawPage]);

  if (!pageCount) {
    return (
      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-6 text-center text-sm text-slate-500">
        No page images yet for this submission.
      </div>
    );
  }

  const scratchSet = new Set(scratchPages ?? []);
  const pages = onlyPages ?? Array.from({ length: pageCount }, (_, i) => i + 1);

  function jumpToPage(n: number) {
    showPage(scrollRef.current, n);
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2">
        <span className="text-xs font-medium text-slate-500">Zoom</span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.max(MIN_ZOOM, +(z - STEP).toFixed(2)))}
          className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
        >
          −
        </button>
        <span className="w-12 text-center text-xs tabular-nums text-slate-600">
          {Math.round(zoom * 100)}%
        </span>
        <button
          type="button"
          onClick={() => setZoom((z) => Math.min(MAX_ZOOM, +(z + STEP).toFixed(2)))}
          className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => setZoom(1)}
          className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
        >
          Fit
        </button>

        {pages.length > 1 && (
          <span className="ml-auto flex flex-wrap items-center gap-1">
            <span className="text-xs font-medium text-slate-500">Page</span>
            {pages.map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => jumpToPage(n)}
                className={
                  scratchSet.has(n)
                    ? "rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-xs font-medium text-amber-800 hover:bg-amber-100"
                    : "rounded border border-slate-300 px-1.5 py-0.5 text-xs font-medium hover:bg-slate-100"
                }
                title={scratchSet.has(n) ? `Page ${n} — marked as scratch` : `Page ${n}`}
              >
                {n}
              </button>
            ))}
          </span>
        )}
      </div>

      {/* The only scroller on this side. Zoom sets the image's own width rather
          than a transform: a scaled element keeps its original layout box, so
          the old `scale(z)` with `width: 100/z%` cancelled itself out exactly
          and the scan never actually got bigger. */}
      <div
        ref={scrollRef}
        className="min-h-0 flex-1 space-y-4 overflow-auto rounded-lg border border-slate-200 bg-slate-200 p-3"
      >
        {pages.map((n) => (
          <div key={n} data-page={n} className="scroll-mt-2">
            <div className="mb-1 flex items-center gap-2">
              <span className="text-xs font-medium text-slate-500">Page {n}</span>
              {scratchSet.has(n) && (
                <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-800">
                  Scratch
                </span>
              )}
            </div>
            {/* The wrapper takes the zoomed width and the image fills it, so a box
                drawn over the page lines up with it at any zoom. */}
            <div className="relative" style={{ width: `${zoom * 100}%` }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/pages/${submissionId}/${n}`}
                alt={`Page ${n}`}
                style={{ width: "100%", maxWidth: "none" }}
                className="rounded border border-slate-300 bg-white"
                loading="lazy"
              />
              {draw && draw.page === n && <BoxOverlay rect={draw.rect} onRect={draw.onRect} />}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
