"use client";

import { createContext, useContext, useEffect, useState } from "react";
import type { IaOwnHighlight } from "@/lib/types";
import { CATEGORY_STYLE, noteDomId, type FeedbackTarget, type TargetCategory } from "@/lib/ia/feedback-targets";
import type { LocatedTarget } from "@/lib/ia/draft-view";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3;
const STEP = 0.25;

/** What the feedback panel needs to offer a "p. N" button that finds a note's highlight. */
export const LocateContext = createContext<{
  located: Record<string, LocatedTarget>;
  locate: (id: string) => void;
} | null>(null);

/** "p. 4 ↗" beside a note whose quote was found on the paper; scrolls the draft to it. */
export function LocateButton({ id }: { id: string }) {
  const ctx = useContext(LocateContext);
  const hit = ctx?.located[id];
  if (!ctx || !hit) return null;
  return (
    <button
      type="button"
      onClick={() => ctx.locate(id)}
      title="Show this on the draft"
      className="ml-1 rounded border border-slate-300 bg-white px-1 py-0 text-[11px] font-medium text-slate-600 hover:bg-slate-100"
    >
      p.&nbsp;{hit.page}&nbsp;↗
    </button>
  );
}

/** Scrolls the draft viewer to a highlight (by target id). */
export function scrollToHighlight(id: string) {
  document.querySelector(`[data-mark-id="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
}

/** Scrolls the feedback panel to a note (opening the checklist it sits in) and flashes it. */
export function scrollToNote(id: string) {
  const el = document.getElementById(noteDomId(id));
  if (!el) return;
  // Keep the checklists folded: only the one holding this note opens.
  document.querySelectorAll<HTMLDetailsElement>("details[data-checklist]").forEach((d) => {
    if (!d.contains(el)) d.open = false;
  });
  let d = el.closest("details");
  while (d) {
    d.open = true;
    d = d.parentElement?.closest("details") ?? null;
  }
  el.scrollIntoView({ block: "center", behavior: "smooth" });
  el.classList.add("ring-4", "ring-blue-400");
  window.setTimeout(() => el.classList.remove("ring-4", "ring-blue-400"), 1600);
}

/**
 * The student's draft, page by page, with each located feedback quote highlighted
 * in its criterion's colour and numbered in the margin. Clicking a highlight selects
 * it and shows its note in the feedback panel.
 */
export function DraftViewer({
  documentId,
  pageCount,
  targets,
  located,
  activeId,
  onSelect,
  names,
  canRemove,
  onRemove,
  addable,
  moderator = false,
}: {
  documentId: number;
  pageCount: number;
  targets: FeedbackTarget[];
  located: Record<string, LocatedTarget>;
  activeId: string | null;
  onSelect: (id: string) => void;
  /** Another subject's IA criteria by letter; left out for the maths exploration (its five and the math check). */
  names?: Record<string, string>;
  /** Whether the selected highlight can be taken off, and how. */
  canRemove?: (id: string) => boolean;
  onRemove?: (id: string) => void;
  /** Adding the teacher's own highlight: the criteria to file it under, and where it goes. */
  addable?: { criteria: { key: string; name: string }[]; onAdd: (criterion: string, h: Omit<IaOwnHighlight, "id">) => void };
  /** A final: every highlight is evidence for a mark, read by the moderator. No "to fix" or "strength". */
  moderator?: boolean;
}) {
  const shownCategories = (Object.keys(CATEGORY_STYLE) as TargetCategory[]).filter((c) => !names || c in names);
  const nameOf = (c: TargetCategory) => names?.[c] ?? CATEGORY_STYLE[c].name;
  const [zoom, setZoom] = useState(1);
  const [show, setShow] = useState(true);
  const [hidden, setHidden] = useState<Set<TargetCategory>>(new Set());
  const pages = Array.from({ length: pageCount }, (_, i) => i + 1);

  // The teacher's own highlight, being made: words to find, or a box drawn on a page.
  const [adding, setAdding] = useState(false);
  const [crit, setCrit] = useState(addable?.criteria[0]?.key ?? "");
  const [kind, setKind] = useState<"issue" | "strength">("issue");
  const [mode, setMode] = useState<"words" | "box">("words");
  const [quote, setQuote] = useState("");
  const [comment, setComment] = useState("");
  const [drawn, setDrawn] = useState<{ page: number; box: [number, number, number, number] } | null>(null);
  const [drag, setDrag] = useState<{ page: number; x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [addedNote, setAddedNote] = useState<string | null>(null);
  const drawing = adding && mode === "box";
  const ready = !!crit && comment.trim().length > 0 && (mode === "words" ? quote.trim().length >= 3 : !!drawn);

  function frac(e: React.PointerEvent<HTMLDivElement>) {
    const r = e.currentTarget.getBoundingClientRect();
    const clamp = (v: number) => Math.min(1, Math.max(0, v));
    return { x: clamp((e.clientX - r.left) / r.width), y: clamp((e.clientY - r.top) / r.height) };
  }
  function resetAdd() {
    setQuote("");
    setComment("");
    setDrawn(null);
    setDrag(null);
  }
  function add() {
    if (!addable || !ready) return;
    addable.onAdd(
      crit,
      mode === "words"
        ? { kind, comment: comment.trim(), quote: quote.trim() }
        : { kind, comment: comment.trim(), page: drawn!.page, box: drawn!.box, location: `p. ${drawn!.page}` }
    );
    setAddedNote(
      mode === "words"
        ? "Added. It appears on the page once it has saved and the words are found (a few seconds)."
        : "Added."
    );
    resetAdd();
    setAdding(false);
  }

  // What is visible with the current edits and the colour filter, numbered in
  // reading order (page, then down the page) so stepping walks the paper.
  const topOf = (t: { at: LocatedTarget }) => Math.min(...t.at.boxes.map((b) => b[1]));
  const placed = targets.filter((t) => t.visible && located[t.id]).map((t) => ({ ...t, at: located[t.id] }));
  const marks = placed
    .filter((t) => !hidden.has(t.category))
    .sort((a, b) => a.at.page - b.at.page || topOf(a) - topOf(b))
    .map((t, i) => ({ ...t, n: i + 1 }));
  const countBy = (c: TargetCategory) => placed.filter((t) => t.category === c).length;
  const unplaced = targets.filter((t) => t.visible && !located[t.id]).length;
  const activeIndex = marks.findIndex((m) => m.id === activeId);

  function step(delta: number) {
    if (marks.length === 0) return;
    const i = activeIndex < 0 ? (delta > 0 ? 0 : marks.length - 1) : (activeIndex + delta + marks.length) % marks.length;
    onSelect(marks[i].id);
    scrollToHighlight(marks[i].id);
  }

  // J / K (or ] / [) step through the highlights, unless typing in a box.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement | null;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return;
      if (e.key === "j" || e.key === "]") {
        e.preventDefault();
        step(1);
      } else if (e.key === "k" || e.key === "[") {
        e.preventDefault();
        step(-1);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-2">
        <span className="text-xs font-medium text-slate-500">Zoom</span>
        <button type="button" onClick={() => setZoom((z) => Math.max(MIN_ZOOM, +(z - STEP).toFixed(2)))} className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100" aria-label="Zoom out">−</button>
        <span className="w-12 text-center text-xs tabular-nums text-slate-600">{Math.round(zoom * 100)}%</span>
        <button type="button" onClick={() => setZoom((z) => Math.min(MAX_ZOOM, +(z + STEP).toFixed(2)))} className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100" aria-label="Zoom in">+</button>
        <button type="button" onClick={() => setZoom(1)} className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100">Fit</button>
        <label className="ml-2 flex items-center gap-1 text-xs text-slate-600">
          <input type="checkbox" checked={show} onChange={(e) => setShow(e.target.checked)} />
          Highlights
        </label>
        {addable && (
          <button
            type="button"
            onClick={() => {
              setAdding((a) => !a);
              setAddedNote(null);
              resetAdd();
            }}
            className={`rounded border px-2 py-1 text-xs font-medium ${adding ? "border-blue-400 bg-blue-50 text-blue-900" : "border-slate-300 hover:bg-slate-100"}`}
          >
            {adding ? "Cancel" : "+ Add a highlight"}
          </button>
        )}
        <span className="ml-auto flex items-center gap-1">
          <button type="button" onClick={() => step(-1)} disabled={marks.length === 0} className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100 disabled:opacity-40" title="Previous highlight (K)" aria-label="Previous highlight">◀</button>
          <span className="min-w-14 text-center text-xs tabular-nums text-slate-600">
            {activeIndex >= 0 ? activeIndex + 1 : "–"} / {marks.length}
          </span>
          <button type="button" onClick={() => step(1)} disabled={marks.length === 0} className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100 disabled:opacity-40" title="Next highlight (J)" aria-label="Next highlight">▶</button>
        </span>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-1.5 text-[11px] text-slate-600">
        <span className="text-slate-500">Show:</span>
        {shownCategories.map((c) => {
          const on = !hidden.has(c);
          return (
            <button
              key={c}
              type="button"
              aria-pressed={on}
              onClick={() =>
                setHidden((prev) => {
                  const next = new Set(prev);
                  if (next.has(c)) next.delete(c);
                  else next.add(c);
                  return next;
                })
              }
              title={`${on ? "Hide" : "Show"} ${nameOf(c)}`}
              className={
                "flex items-center gap-1 rounded-full border px-2 py-0.5 " +
                (on ? "border-slate-400 bg-white text-slate-700" : "border-slate-200 bg-slate-100 text-slate-400 line-through")
              }
            >
              <span className="inline-block h-2.5 w-2.5 rounded-sm border border-slate-400" style={{ background: on ? CATEGORY_STYLE[c].hex : "transparent" }} />
              {c === "M" ? "Math" : c} <span className="tabular-nums">{countBy(c)}</span>
            </button>
          );
        })}
        {hidden.size > 0 && (
          <button type="button" onClick={() => setHidden(new Set())} className="underline">
            Show all
          </button>
        )}
        <span className="ml-auto text-slate-400">J / K steps through highlights</span>
      </div>
      {adding && addable && (
        <div className="shrink-0 space-y-2 rounded-md border border-blue-200 bg-blue-50/60 p-3 text-xs text-slate-700">
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-1">
              Criterion
              <select value={crit} onChange={(e) => setCrit(e.target.value)} className="rounded border border-slate-300 px-1.5 py-1 text-xs">
                {addable.criteria.map((c) => (
                  <option key={c.key} value={c.key}>
                    {c.key} · {c.name}
                  </option>
                ))}
              </select>
            </label>
            <span className={moderator ? "hidden" : "flex items-center gap-2"}>
              <label className="flex items-center gap-1">
                <input type="radio" checked={kind === "issue"} onChange={() => setKind("issue")} /> To fix
              </label>
              <label className="flex items-center gap-1">
                <input type="radio" checked={kind === "strength"} onChange={() => setKind("strength")} /> Strength
              </label>
            </span>
            <span className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setMode("words")}
                className={`rounded border px-2 py-0.5 ${mode === "words" ? "border-slate-500 bg-white font-medium" : "border-slate-300"}`}
              >
                Words
              </button>
              <button
                type="button"
                onClick={() => setMode("box")}
                className={`rounded border px-2 py-0.5 ${mode === "box" ? "border-slate-500 bg-white font-medium" : "border-slate-300"}`}
              >
                Draw a box
              </button>
            </span>
          </div>
          {mode === "words" ? (
            <textarea
              value={quote}
              onChange={(e) => setQuote(e.target.value)}
              rows={2}
              placeholder={`Copy a few words from the ${moderator ? "final" : "draft"}, exactly as written (part of a sentence is enough)`}
              className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
            />
          ) : (
            <p className={drawn ? "text-emerald-800" : "text-slate-600"}>
              {drawn
                ? `Box drawn on page ${drawn.page}. Drag again to redraw it.`
                : "Drag across the page over the picture, graph or table."}
            </p>
          )}
          <textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            placeholder={moderator ? "What this shows for the criterion (the moderator reads this)" : "Your comment"}
            className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={add}
              disabled={!ready}
              className="rounded bg-blue-600 px-3 py-1 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
            >
              Add highlight
            </button>
            <span className="text-slate-500">
              {moderator
                ? "Printed in the margin of the moderator copy. Write about the work, not to the student."
                : kind === "issue"
                  ? "Shown on the student's copy too."
                  : "Shown on your copy; the student's copy only highlights what to fix."}
            </span>
          </div>
        </div>
      )}
      {addedNote && !adding && <p className="shrink-0 text-xs text-emerald-800">{addedNote}</p>}
      {activeId && canRemove?.(activeId) && onRemove && marks.some((m) => m.id === activeId) && (
        <div className="flex shrink-0 items-center gap-2 rounded-md border border-slate-200 bg-white px-3 py-1.5 text-xs">
          <span className="min-w-0 flex-1 truncate text-slate-700">
            {(() => {
              const m = marks.find((x) => x.id === activeId)!;
              return `${m.n}. ${m.label}`;
            })()}
          </span>
          <button
            type="button"
            onClick={() => onRemove(activeId)}
            className="shrink-0 rounded border border-rose-300 px-2 py-0.5 font-medium text-rose-800 hover:bg-rose-50"
          >
            Remove this highlight
          </button>
        </div>
      )}
      {unplaced > 0 && (
        <p className="shrink-0 text-xs text-slate-500">
          {unplaced} note{unplaced === 1 ? "" : "s"} could not be placed on a page (the quote was not found in the PDF&rsquo;s text) — they are still in the feedback.
        </p>
      )}

      <div className="min-h-0 flex-1 space-y-4 overflow-auto rounded-lg border border-slate-200 bg-slate-200 p-3">
        {pages.map((n) => (
          <div key={n} data-page={n}>
            <p className="mb-1 text-xs font-medium text-slate-500">Page {n}</p>
            <div
              className={`relative inline-block ${drawing ? "cursor-crosshair touch-none select-none" : ""}`}
              style={{ width: `${zoom * 100}%` }}
              onPointerDown={(e) => {
                if (!drawing) return;
                e.preventDefault();
                const p = frac(e);
                e.currentTarget.setPointerCapture(e.pointerId);
                setDrag({ page: n, x0: p.x, y0: p.y, x1: p.x, y1: p.y });
              }}
              onPointerMove={(e) => {
                if (!drawing || !drag || drag.page !== n) return;
                const p = frac(e);
                setDrag({ ...drag, x1: p.x, y1: p.y });
              }}
              onPointerUp={() => {
                if (!drawing || !drag || drag.page !== n) return;
                const box: [number, number, number, number] = [
                  Math.min(drag.x0, drag.x1),
                  Math.min(drag.y0, drag.y1),
                  Math.max(drag.x0, drag.x1),
                  Math.max(drag.y0, drag.y1),
                ];
                if (box[2] - box[0] > 0.01 && box[3] - box[1] > 0.01) setDrawn({ page: n, box });
                setDrag(null);
              }}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/ia/draft-page/${documentId}/${n}`}
                alt={`Draft page ${n}`}
                className="block w-full rounded border border-slate-300 bg-white"
                loading="lazy"
              />
              {(() => {
                const b =
                  drag && drag.page === n
                    ? [Math.min(drag.x0, drag.x1), Math.min(drag.y0, drag.y1), Math.max(drag.x0, drag.x1), Math.max(drag.y0, drag.y1)]
                    : drawing && drawn?.page === n
                      ? drawn.box
                      : null;
                return b ? (
                  <div
                    className="pointer-events-none absolute rounded-sm border-2 border-dashed border-blue-600 bg-blue-400/15"
                    style={{ left: `${b[0] * 100}%`, top: `${b[1] * 100}%`, width: `${(b[2] - b[0]) * 100}%`, height: `${(b[3] - b[1]) * 100}%` }}
                  />
                ) : null;
              })()}
              {show &&
                !drawing &&
                marks
                  .filter((m) => m.at.page === n)
                  .map((m) => {
                    const color = CATEGORY_STYLE[m.category].hex;
                    const active = m.id === activeId;
                    const top = Math.min(...m.at.boxes.map((b) => b[1]));
                    return (
                      <div key={m.id} data-mark-id={m.id}>
                        {m.at.boxes.map((b, k) => (
                          <button
                            key={k}
                            type="button"
                            onClick={() => onSelect(m.id)}
                            title={`${m.n}. ${m.label}`}
                            aria-label={`Highlight ${m.n}: ${m.label}`}
                            className="absolute cursor-pointer rounded-sm mix-blend-multiply"
                            style={{
                              left: `${b[0] * 100}%`,
                              top: `${b[1] * 100}%`,
                              width: `${(b[2] - b[0]) * 100}%`,
                              height: `${(b[3] - b[1]) * 100}%`,
                              background: color,
                              opacity: active ? 0.75 : 0.45,
                              outline: active ? "2px solid #1e3a8a" : "none",
                            }}
                          />
                        ))}
                        <button
                          type="button"
                          onClick={() => onSelect(m.id)}
                          aria-label={`Note ${m.n}`}
                          className="absolute flex h-4 min-w-4 items-center justify-center rounded px-0.5 text-[10px] font-semibold text-slate-900 shadow-sm"
                          style={{ right: "1.5%", top: `${top * 100}%`, background: color, outline: active ? "2px solid #1e3a8a" : "none" }}
                        >
                          {m.n}
                        </button>
                      </div>
                    );
                  })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
