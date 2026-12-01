"use client";

import { useEffect, useRef, useState } from "react";
import { IA_CRITERIA } from "@/lib/types";
import type { IaCalibrationReview } from "@/lib/types";

const VERDICT: Record<IaCalibrationReview["criteria"][number]["verdict"], { text: string; cls: string }> = {
  agree: { text: "agree", cls: "bg-emerald-100 text-emerald-800" },
  "tool-higher": { text: "tool higher", cls: "bg-rose-100 text-rose-800" },
  "tool-lower": { text: "tool lower", cls: "bg-amber-100 text-amber-800" },
  unclear: { text: "no level given", cls: "bg-slate-100 text-slate-600" },
};

/**
 * The teacher's own marking of the draft, the comparison with the tool's feedback,
 * and the calibration notes it proposes. Her text is read by "Regenerate feedback"
 * and "Write student feedback"; a note she adds goes into the calibration file that
 * every future run reads.
 */
export function CalibrationPanel({
  explorationId,
  initialMarking,
  initialReview,
  hasFeedback,
  feedbackGeneratedAt,
  onMarkingChange,
  currentLevels,
  onUseMyLevels,
}: {
  explorationId: number;
  initialMarking: string;
  initialReview: IaCalibrationReview | null;
  hasFeedback: boolean;
  feedbackGeneratedAt?: string | null;
  /** Keeps the parent's copy of the text current, so a remount does not show stale text. */
  onMarkingChange?: (text: string) => void;
  /** The levels in the draft feedback now, by criterion. */
  currentLevels?: Record<string, number>;
  /** Puts the teacher's levels from her marking into the draft feedback. */
  onUseMyLevels?: (levels: Record<string, number>) => void;
}) {
  const [usedMine, setUsedMine] = useState(false);
  const [open, setOpen] = useState(!!initialMarking || !!initialReview);
  const [marking, setMarking] = useState(initialMarking);
  const [review, setReview] = useState<IaCalibrationReview | null>(initialReview);
  const [saving, setSaving] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [comparing, setComparing] = useState(false);
  const [applying, setApplying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [chosen, setChosen] = useState<Set<number>>(new Set());
  const lastSaved = useRef(initialMarking);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  async function save(text: string): Promise<boolean> {
    if (text === lastSaved.current) return true;
    setSaving("saving");
    try {
      const res = await fetch("/api/ia/calibration/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ explorationId, teacherMarking: text }),
      });
      if (!res.ok) throw new Error();
      lastSaved.current = text;
      setSaving("saved");
      return true;
    } catch {
      setSaving("error");
      return false;
    }
  }

  // Autosave a moment after typing stops.
  useEffect(() => {
    if (marking === lastSaved.current) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void save(marking), 800);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [marking]);

  async function compare() {
    if (!(await save(marking))) return;
    setComparing(true);
    setError(null);
    try {
      const res = await fetch("/api/ia/calibration/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ explorationId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError((json && json.error) ?? `Comparison failed (${res.status}).`);
        return;
      }
      setReview(json.review as IaCalibrationReview);
      setChosen(new Set());
    } catch {
      setError("Network error — could not reach the server.");
    } finally {
      setComparing(false);
    }
  }

  async function apply() {
    if (chosen.size === 0) return;
    setApplying(true);
    setError(null);
    try {
      const res = await fetch("/api/ia/calibration/apply", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ explorationId, indexes: [...chosen] }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setError((json && json.error) ?? `Could not add the notes (${res.status}).`);
        return;
      }
      setReview(json.review as IaCalibrationReview);
      setChosen(new Set());
    } catch {
      setError("Network error — could not reach the server.");
    } finally {
      setApplying(false);
    }
  }

  const stale = !!review && !!feedbackGeneratedAt && review.feedbackGeneratedAt !== feedbackGeneratedAt;
  const name = (k: string) => IA_CRITERIA.find((c) => c.key === k)?.name ?? k;
  const max = (k: string) => IA_CRITERIA.find((c) => c.key === k)?.max ?? "";

  return (
    <section className="rounded-md border border-slate-200 bg-slate-50/60 p-3">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center justify-between text-left">
        <span>
          <span className="text-sm font-medium text-slate-800">Your marking &amp; calibration</span>
          <span className="ml-2 text-xs text-slate-500">
            {marking.trim() ? "Read by Regenerate feedback and Write student feedback" : "Optional — your own levels and reasons for this draft"}
          </span>
        </span>
        <span className="text-xs text-slate-500">{open ? "Hide" : "Show"}</span>
      </button>

      {open && (
        <div className="mt-3 space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-600">
              Your levels, reasons, and any instructions for the generator on this draft
            </label>
            <textarea
              value={marking}
              onChange={(e) => {
                setMarking(e.target.value);
                onMarkingChange?.(e.target.value);
              }}
              rows={8}
              placeholder={"e.g.\nA 3/4 — structure and aim are clear; the by-hand r and regression calculations are irrelevant (technology expected), so not concise.\nE 2/6 — scatter looks horizontal and this is never recognised; no outlier check; r ≈ 0.5 called a positive relationship; …"}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs leading-relaxed"
            />
            <div className="mt-1 flex flex-wrap items-center gap-3">
              <span className="text-xs text-slate-500">
                {saving === "saving" ? "Saving…" : saving === "saved" ? "✓ Saved" : saving === "error" ? <span className="text-rose-700">Not saved — try again</span> : ""}
              </span>
              <span className="ml-auto flex gap-2">
                <button
                  type="button"
                  onClick={compare}
                  disabled={comparing || !marking.trim() || !hasFeedback}
                  title={!hasFeedback ? "Generate the draft feedback first" : "Compare your marking with the tool's feedback and propose calibration notes"}
                  className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
                >
                  {comparing ? "Comparing…" : review ? "Compare again" : "Compare with the tool's feedback"}
                </button>
              </span>
            </div>
            {error && <p className="mt-1 text-xs text-rose-700">{error}</p>}
          </div>

          {review && (
            <div className="space-y-3">
              {stale && (
                <p className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs text-amber-800">
                  This comparison was made against an earlier generation of the feedback. Compare again to see where the current feedback stands.
                </p>
              )}
              <table className="w-full text-xs">
                <thead>
                  <tr className="text-left text-slate-500">
                    <th className="py-1 pr-2">Criterion</th>
                    <th className="py-1 pr-2">You</th>
                    <th className="py-1 pr-2">Tool</th>
                    <th className="py-1 pr-2"></th>
                    <th className="py-1">Where they differ</th>
                  </tr>
                </thead>
                <tbody>
                  {review.criteria.map((c) => (
                    <tr key={c.criterion} className="border-t border-slate-200 align-top">
                      <td className="py-1.5 pr-2 font-medium text-slate-800">
                        {c.criterion} · {name(c.criterion)}
                      </td>
                      <td className="py-1.5 pr-2 tabular-nums">{c.teacherLevel ?? "—"}/{max(c.criterion)}</td>
                      <td className="py-1.5 pr-2 tabular-nums">{c.toolLevel}/{max(c.criterion)}</td>
                      <td className="py-1.5 pr-2">
                        <span className={`rounded px-1.5 py-0.5 ${VERDICT[c.verdict].cls}`}>{VERDICT[c.verdict].text}</span>
                      </td>
                      <td className="py-1.5 text-slate-700">
                        {c.differences.length ? (
                          <ul className="list-disc pl-4">
                            {c.differences.map((d, i) => (
                              <li key={i}>{d}</li>
                            ))}
                          </ul>
                        ) : (
                          <span className="text-slate-400">—</span>
                        )}
                        {(c.teacherReasons || c.toolReasons) && (
                          <details className="mt-1">
                            <summary className="cursor-pointer text-slate-500">Reasons on each side</summary>
                            {c.teacherReasons && <p className="mt-1"><b>You:</b> {c.teacherReasons}</p>}
                            {c.toolReasons && <p className="mt-1"><b>Tool:</b> {c.toolReasons}</p>}
                          </details>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              {/* The comparison only reports; this is where the teacher's levels go into the feedback. */}
              {onUseMyLevels &&
                currentLevels &&
                (() => {
                  const differ = review.criteria.filter(
                    (c) =>
                      c.teacherLevel !== null &&
                      currentLevels[c.criterion] !== undefined &&
                      currentLevels[c.criterion] !== c.teacherLevel
                  );
                  if (differ.length === 0) {
                    return review.criteria.some((c) => c.teacherLevel !== null) ? (
                      <p className="text-xs text-emerald-800">
                        {usedMine ? "✓ Your levels are now in the feedback below; it saves by itself." : "The feedback already has your levels."}
                      </p>
                    ) : null;
                  }
                  return (
                    <div className="flex flex-wrap items-center gap-3 rounded-md border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
                      <span className="min-w-0 flex-1">
                        The feedback still has the tool&rsquo;s level for{" "}
                        {differ.map((c) => `${c.criterion} (${currentLevels[c.criterion]} → yours ${c.teacherLevel})`).join(", ")}.
                        Comparing changes nothing by itself.
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          onUseMyLevels(Object.fromEntries(differ.map((c) => [c.criterion, c.teacherLevel as number])));
                          setUsedMine(true);
                        }}
                        className="rounded-md bg-amber-700 px-3 py-1 font-medium text-white hover:bg-amber-800"
                      >
                        Use my levels in the feedback
                      </button>
                    </div>
                  );
                })()}

              {review.rootCauses.length > 0 && (
                <div>
                  <p className="text-xs font-medium text-slate-600">Patterns behind the differences</p>
                  <ul className="mt-1 list-disc pl-5 text-xs text-slate-700">
                    {review.rootCauses.map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between">
                  <p className="text-xs font-medium text-slate-600">Proposed calibration notes (for all future marking)</p>
                  <button
                    type="button"
                    onClick={apply}
                    disabled={applying || chosen.size === 0}
                    className="rounded-md bg-indigo-600 px-3 py-1 text-xs font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {applying ? "Adding…" : `Add selected to calibration notes${chosen.size ? ` (${chosen.size})` : ""}`}
                  </button>
                </div>
                {review.proposedNotes.length === 0 ? (
                  <p className="mt-1 text-xs text-slate-500">No general rule came out of this comparison.</p>
                ) : (
                  <ul className="mt-1 space-y-1.5">
                    {review.proposedNotes.map((n, i) => (
                      <li key={i} className={`rounded-md border p-2 text-xs ${n.applied ? "border-emerald-200 bg-emerald-50/60" : "border-slate-200 bg-white"}`}>
                        <label className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            className="mt-0.5"
                            disabled={!!n.applied}
                            checked={!!n.applied || chosen.has(i)}
                            onChange={(e) =>
                              setChosen((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(i);
                                else next.delete(i);
                                return next;
                              })
                            }
                          />
                          <span>
                            <span className="font-medium text-slate-800">{n.criterion === "General" ? "All criteria" : `${n.criterion} · ${name(n.criterion)}`}</span>
                            {n.applied && <span className="ml-2 rounded bg-emerald-100 px-1.5 py-0.5 text-emerald-800">added</span>}
                            <span className="block text-slate-800">{n.note}</span>
                            {n.rationale && <span className="block text-slate-500">{n.rationale}</span>}
                          </span>
                        </label>
                      </li>
                    ))}
                  </ul>
                )}
                <p className="mt-1 text-xs text-slate-500">
                  Added notes go to the calibration file every run reads (specs/reference/ia-calibration-notes.md), under “Calibration notes added from the tool”.
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
