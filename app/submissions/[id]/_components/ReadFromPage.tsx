"use client";

import { useState } from "react";
import {
  approveFromPage,
  keptFromPage,
  rejectFromPage,
  waitingFromPage,
} from "@/lib/submissions/from-page";
import type { TranscriptQuestion } from "@/lib/types";
import type { PageBox } from "./PageViewer";

/** Where the teacher is pointing: a page, and a box on it once she has drawn one. */
export type ReadTarget = { questionId: number; page: number; rect: PageBox | null };

const pagesText = (pages: number[]) =>
  pages.length === 0 ? "another page" : `page${pages.length === 1 ? "" : "s"} ${pages.join(", ")}`;

/**
 * For an answer written somewhere else: on another page, or on a sheet added to
 * the paper. The teacher names the page (and may draw a box round the answer on
 * it); only that is read, for this question only. The lines arrive waiting, out of
 * the answer, until she keeps them, and nothing is marked again before she says so.
 */
export function ReadFromPage({
  submissionId,
  questionId,
  questionNumber,
  pageCount,
  transcript,
  target,
  onTarget,
  onContent,
  onMarkAgain,
  marking,
}: {
  submissionId: number;
  questionId: number;
  questionNumber: string;
  pageCount: number;
  transcript: TranscriptQuestion | null;
  /** Set while this question is choosing a page or a box. */
  target: ReadTarget | null;
  onTarget: (target: ReadTarget | null) => void;
  /** The question's lines as they now stand (already saved). */
  onContent: (content: TranscriptQuestion) => void;
  /**
   * Marks the paper again, as "Run grading" does. Left out on a Diploma paper,
   * where that would redo every question and replace marks ticked by hand.
   */
  onMarkAgain?: () => void;
  /** A marking run is under way. */
  marking: boolean;
}) {
  const [page, setPage] = useState(Math.min(2, pageCount));
  const [busy, setBusy] = useState<"read" | "save" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const open = target?.questionId === questionId;
  const drawing = open && target !== null;
  const waiting = waitingFromPage(transcript);
  const kept = keptFromPage(transcript);
  const button =
    "rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50";

  async function read() {
    setBusy("read");
    setError(null);
    setNote(null);
    try {
      const res = await fetch("/api/review/read-from-page", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissionId, questionId, page, rect: target?.rect ?? null, current: transcript }),
      });
      const json = (await res.json().catch(() => null)) as
        | { added: number; content: TranscriptQuestion }
        | { error: string }
        | null;
      if (!res.ok || !json || "error" in json) {
        setError((json && "error" in json && json.error) || `Could not read page ${page} (${res.status}).`);
        return;
      }
      if (json.added === 0) {
        setNote(
          target?.rect
            ? `Nothing could be read in that box on page ${page}.`
            : `Nothing on page ${page} could be told to belong to question ${questionNumber}. Draw a box round the answer and read it again.`
        );
        return;
      }
      onContent(json.content);
      onTarget(null);
    } catch {
      setError("Could not reach the app.");
    } finally {
      setBusy(null);
    }
  }

  /** Keeps or removes the waiting lines, saved at once so a marking run sees them. */
  async function settle(keep: boolean, thenMark: boolean) {
    if (!transcript) return;
    const content = keep ? approveFromPage(transcript) : rejectFromPage(transcript);
    setBusy("save");
    setError(null);
    try {
      const res = await fetch("/api/review/transcript", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissionId, questionId, content, mode: "autosave" }),
      });
      if (!res.ok) {
        setError(`Could not save (${res.status}). Nothing was changed.`);
        return;
      }
      onContent(content);
      setNote(
        keep
          ? thenMark
            ? null
            : onMarkAgain
              ? "Kept. The mark has not changed: use Run grading when you want the paper marked again."
              : "Kept. The marks have not changed. Tick this question's marks yourself; Run grading would mark the whole paper again and replace marks you changed by hand."
          : "Removed."
      );
      if (keep && thenMark) onMarkAgain?.();
    } catch {
      setError("Could not reach the app. Nothing was changed.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 text-sm print:hidden">
      {waiting.count > 0 && (
        <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-amber-900">
          <p>
            <span className="font-semibold">
              {waiting.count} line{waiting.count === 1 ? "" : "s"} read from {pagesText(waiting.pages)}{" "}
              {waiting.count === 1 ? "is" : "are"} waiting for you.
            </span>{" "}
            {waiting.count === 1 ? "It is" : "They are"} at the end of the lines above, shown as not part of the
            answer. Check {waiting.count === 1 ? "it" : "them"} against the page and correct anything misread, then
            choose. Nothing is marked again until you do.
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            {onMarkAgain && (
              <button
                type="button"
                disabled={busy !== null || marking}
                onClick={() => settle(true, true)}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
              >
                {marking ? "Marking…" : "Keep and mark the paper again"}
              </button>
            )}
            <button type="button" disabled={busy !== null} onClick={() => settle(true, false)} className={button}>
              {onMarkAgain ? "Keep, mark later" : "Keep"}
            </button>
            <button type="button" disabled={busy !== null} onClick={() => settle(false, false)} className={button}>
              Remove
            </button>
          </div>
        </div>
      )}

      {!open ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <button
            type="button"
            disabled={pageCount < 1}
            onClick={() => {
              setError(null);
              setNote(null);
              onTarget({ questionId, page, rect: null });
            }}
            className={button}
          >
            Answer is on another page…
          </button>
          {kept.count > 0 && (
            <span className="text-xs text-slate-600">
              {kept.count} line{kept.count === 1 ? "" : "s"} of this answer came from {pagesText(kept.pages)}.
            </span>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          <p className="font-medium text-slate-800">Read question {questionNumber} from another page</p>
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2 text-slate-700">
              Page
              <select
                value={page}
                disabled={busy !== null}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setPage(next);
                  // A box belongs to the page it was drawn on.
                  onTarget({ questionId, page: next, rect: null });
                }}
                className="rounded-md border border-slate-300 bg-white px-2 py-1"
              >
                {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              disabled={busy !== null}
              onClick={read}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
            >
              {busy === "read"
                ? `Reading page ${page}… (up to a minute)`
                : target?.rect
                  ? "Read what is in the box"
                  : "Read this question from the page"}
            </button>
            {target?.rect && (
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => onTarget({ questionId, page, rect: null })}
                className={button}
              >
                Clear the box
              </button>
            )}
            <button type="button" disabled={busy !== null} onClick={() => onTarget(null)} className={button}>
              Cancel
            </button>
          </div>
          <p className="text-xs text-slate-600">
            {drawing && target?.rect
              ? `Only the box on page ${page} will be read.`
              : `Page ${page} is outlined in blue on the left. Drag a box round the answer there to read only that part, or read the whole page and let the app pick out this question's work.`}{" "}
            The rest of the paper is not read again.
          </p>
        </div>
      )}

      {error && <p className="text-xs text-red-700">{error}</p>}
      {note && <p className="text-xs text-slate-600">{note}</p>}
    </div>
  );
}
