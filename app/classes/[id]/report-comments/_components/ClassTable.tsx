"use client";

import Link from "next/link";
import { useState } from "react";
import { commentLength, COMMENT_MAX, COMMENT_MIN, mypGrade, SELF_DIRECTION_SCALE } from "@/lib/report-comments/rules";
import { saveClassRowsAction, setModelFromSavedAction } from "../actions";

export type ClassRow = {
  studentId: number;
  name: string;
  /** Per criterion: the best-fit suggestion and why. */
  suggestions: Record<string, { level: number | null; reason: string }>;
  levels: Record<string, number>;
  grade: number | null;
  gradeSuggestion: number | null;
  selfDirection: string | null;
  selfDirectionSuggestion: string | null;
  note: string;
  /** With the name in as the screen shows it. */
  comment: string;
  entered: boolean;
  /** Marked as a model for future drafts. */
  isModel: boolean;
  /** Nothing saved yet: the levels on screen are suggestions. */
  fromSuggestions: boolean;
};

type Status = { state: "waiting" | "writing" | "done" | "error"; message?: string };

const LETTERS = ["A", "B", "C", "D"] as const;
const AT_ONCE = 4;
const cell = "rounded-md border border-slate-300 px-1.5 py-1 text-sm";
const button = "rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-60";
const quiet = "rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-60";

/**
 * Every student on one table: set the levels, Self Direction and a note for
 * each, save, then have all the comments drafted at once. Each draft is its own
 * request, a few at a time, so the table fills in as they come back.
 */
export function ClassTable({
  classId,
  semester,
  kind,
  initial,
  studentHref,
}: {
  classId: number;
  semester: string;
  kind: "myp" | "dp";
  initial: ClassRow[];
  studentHref: Record<number, string>;
}) {
  const [rows, setRows] = useState(initial);
  const [dirty, setDirty] = useState(initial.some((r) => r.fromSuggestions));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [redo, setRedo] = useState(false);
  const [status, setStatus] = useState<Record<number, Status>>({});
  const [running, setRunning] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);

  const update = (id: number, patch: Partial<ClassRow>) => {
    setRows((rs) => rs.map((r) => (r.studentId === id ? { ...r, ...patch } : r)));
    setDirty(true);
    setSaved(null);
  };

  async function saveAll(): Promise<boolean> {
    setSaving(true);
    setError(null);
    setSaved(null);
    try {
      const result = await saveClassRowsAction(
        classId,
        semester,
        rows.map((r) => ({
          studentId: r.studentId,
          levels: r.levels,
          grade: r.grade,
          selfDirection: r.selfDirection,
          note: r.note,
        }))
      );
      if (result.error) {
        setError(result.error);
        return false;
      }
      setDirty(false);
      setSaved(`Saved ${result.saved} students ✓`);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setSaving(false);
    }
  }

  async function draftAll() {
    if (!(await saveAll())) return;
    const todo = rows.filter((r) => redo || !r.comment.trim()).map((r) => r.studentId);
    if (todo.length === 0) {
      setSaved("Saved ✓. Every student already has a comment: tick “Write new drafts for those too” to redo them.");
      return;
    }
    setRunning(true);
    setStatus(Object.fromEntries(todo.map((id) => [id, { state: "waiting" }])));
    const queue = [...todo];
    const worker = async () => {
      for (let id = queue.shift(); id !== undefined; id = queue.shift()) {
        setStatus((s) => ({ ...s, [id]: { state: "writing" } }));
        try {
          const res = await fetch("/api/report-comments/draft", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ classId, studentId: id, semester }),
          });
          const body = (await res.json()) as { comment?: string; error?: string };
          if (!res.ok || body.error || body.comment == null) throw new Error(body.error ?? `HTTP ${res.status}`);
          setRows((rs) => rs.map((r) => (r.studentId === id ? { ...r, comment: body.comment! } : r)));
          setStatus((s) => ({ ...s, [id]: { state: "done" } }));
        } catch (err) {
          setStatus((s) => ({ ...s, [id]: { state: "error", message: err instanceof Error ? err.message : String(err) } }));
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, todo.length) }, worker));
    setRunning(false);
  }

  const statuses = Object.values(status);
  const finished = statuses.filter((s) => s.state === "done" || s.state === "error").length;
  const failed = statuses.filter((s) => s.state === "error").length;

  const [modelBusy, setModelBusy] = useState<number | null>(null);
  const [modelError, setModelError] = useState<Record<number, string>>({});
  async function toggleModel(r: ClassRow) {
    setModelBusy(r.studentId);
    try {
      const res = await setModelFromSavedAction(classId, r.studentId, semester, !r.isModel);
      if (res.error) setModelError((e) => ({ ...e, [r.studentId]: res.error! }));
      else {
        setModelError((e) => ({ ...e, [r.studentId]: "" }));
        setRows((rs) => rs.map((x) => (x.studentId === r.studentId ? { ...x, isModel: !x.isModel } : x)));
      }
    } finally {
      setModelBusy(null);
    }
  }

  async function copy(r: ClassRow) {
    try {
      await navigator.clipboard.writeText(r.comment.trim());
      setCopied(r.studentId);
      setTimeout(() => setCopied(null), 2500);
    } catch {
      setCopied(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="look-panel flex flex-wrap items-center gap-3">
        <button type="button" onClick={saveAll} disabled={saving || running} className={quiet}>
          {saving && !running ? "Saving…" : "Save all"}
        </button>
        <button type="button" onClick={draftAll} disabled={saving || running} className={button}>
          {running ? `Writing comments… ${finished} of ${statuses.length}` : "Save and draft all comments"}
        </button>
        <label className="flex items-center gap-1.5 text-sm text-slate-700">
          <input type="checkbox" checked={redo} onChange={(e) => setRedo(e.target.checked)} disabled={running} />
          Write new drafts for students who already have a comment
        </label>
        {dirty && !saving && <span className="text-sm text-amber-700">Unsaved changes</span>}
        {saved && !dirty && (
          <span role="status" className="text-sm font-medium text-emerald-700">
            {saved}
          </span>
        )}
        {error && <span className="text-sm text-red-700">{error}</span>}
        {!running && statuses.length > 0 && (
          <span role="status" className={`text-sm font-medium ${failed ? "text-red-700" : "text-emerald-700"}`}>
            {statuses.length - failed} comment{statuses.length - failed === 1 ? "" : "s"} written ✓
            {failed > 0 && ` · ${failed} failed (reason in the row)`}
          </span>
        )}
      </div>
      {running && (
        <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200" aria-hidden>
          <div className="h-full bg-slate-900 transition-all" style={{ width: `${(finished / Math.max(1, statuses.length)) * 100}%` }} />
        </div>
      )}
      <p className="text-sm text-slate-600">
        Levels start at the app&rsquo;s best-fit suggestion until you save; under each level is the suggestion, in amber where yours differs. Open a student for the reasoning. Drafts are written
        from what is saved, a few at a time; stay on this page until they finish. Open a student to read the evidence,
        edit the comment and mark it entered in Toddle.
      </p>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-300 text-left text-xs uppercase tracking-wider text-slate-500">
              <th className="py-2 pr-2">Student</th>
              {kind === "myp" ? LETTERS.map((l) => <th key={l} className="px-1 py-2 text-center">{l}</th>) : null}
              <th className="px-1 py-2 text-center">Grade</th>
              <th className="px-1 py-2">Self Direction</th>
              <th className="px-1 py-2">Your note (optional)</th>
              <th className="py-2 pl-2">Comment</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const grade = kind === "myp" ? (mypGrade(LETTERS.map((l) => r.levels[l] ?? null))?.grade ?? null) : r.grade;
              const s = status[r.studentId];
              const length = commentLength(r.comment);
              return (
                <tr key={r.studentId} className="border-b border-slate-200 align-top">
                  <td className="py-2 pr-2 font-medium">
                    <Link href={studentHref[r.studentId]} className="underline-offset-2 hover:underline">
                      {r.name}
                    </Link>
                    {r.entered && <span className="ml-1 text-emerald-600" title="Entered in Toddle">✓</span>}
                    <Link href={studentHref[r.studentId]} className="mt-0.5 block text-xs font-normal text-slate-500 underline underline-offset-2">
                      Reasoning and evidence
                    </Link>
                  </td>
                  {kind === "myp" &&
                    LETTERS.map((l) => {
                      const sug = r.suggestions[l];
                      const value = r.levels[l];
                      return (
                        <td key={l} className="px-1 py-2 text-center">
                          <select
                            aria-label={`${r.name} criterion ${l}`}
                            title={sug?.level != null ? `Suggested ${sug.level}. ${sug.reason}` : sug?.reason}
                            value={value ?? ""}
                            onChange={(e) => {
                              const next = { ...r.levels };
                              if (e.target.value === "") delete next[l];
                              else next[l] = Number(e.target.value);
                              update(r.studentId, { levels: next });
                            }}
                            className={`${cell} ${sug?.level != null && value !== sug.level ? "border-amber-400" : ""}`}
                          >
                            <option value="">–</option>
                            {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                              <option key={n} value={n}>
                                {n}
                              </option>
                            ))}
                          </select>
                          <span
                            className={`mt-0.5 block text-[11px] ${
                              sug?.level != null && value !== sug.level ? "font-semibold text-amber-700" : "text-slate-500"
                            }`}
                          >
                            {sug?.level != null ? `sugg. ${sug.level}` : "no work"}
                          </span>
                        </td>
                      );
                    })}
                  <td className="px-1 py-2 text-center">
                    {kind === "myp" ? (
                      <span className="inline-block pt-1 font-semibold">{grade ?? "–"}</span>
                    ) : (
                      <select
                        aria-label={`${r.name} grade`}
                        title={r.gradeSuggestion != null ? `Suggested ${r.gradeSuggestion}` : undefined}
                        value={r.grade ?? ""}
                        onChange={(e) => update(r.studentId, { grade: e.target.value === "" ? null : Number(e.target.value) })}
                        className={cell}
                      >
                        <option value="">–</option>
                        {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                          <option key={n} value={n}>
                            {n}
                          </option>
                        ))}
                      </select>
                    )}
                  </td>
                  <td className="px-1 py-2">
                    <select
                      aria-label={`${r.name} Self Direction`}
                      value={r.selfDirection ?? ""}
                      onChange={(e) => update(r.studentId, { selfDirection: e.target.value || null })}
                      className={cell}
                    >
                      <option value="">–</option>
                      {SELF_DIRECTION_SCALE.map((sd) => (
                        <option key={sd.level} value={sd.level}>
                          {sd.number} {sd.level}
                          {r.selfDirectionSuggestion === sd.level ? " (suggested)" : ""}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="px-1 py-2">
                    <textarea
                      aria-label={`${r.name} note`}
                      value={r.note}
                      rows={2}
                      onChange={(e) => update(r.studentId, { note: e.target.value })}
                      className={`${cell} w-48`}
                    />
                  </td>
                  <td className="min-w-[18rem] py-2 pl-2">
                    {s?.state === "waiting" && <p className="text-slate-500">Waiting…</p>}
                    {s?.state === "writing" && <p className="text-slate-700">Writing…</p>}
                    {s?.state === "error" && <p className="text-red-700">Not written: {s.message}</p>}
                    {modelError[r.studentId] && <p className="text-xs text-red-700">{modelError[r.studentId]}</p>}
                    {r.comment.trim() && s?.state !== "writing" && (
                      <>
                        <p className="line-clamp-3 text-slate-700">{r.comment}</p>
                        <div className="mt-1 flex items-center gap-2">
                          <span
                            className={`text-xs font-semibold ${
                              length >= COMMENT_MIN && length <= COMMENT_MAX ? "text-emerald-700" : "text-red-700"
                            }`}
                          >
                            {length} / {COMMENT_MAX}
                          </span>
                          <button type="button" onClick={() => copy(r)} className="text-xs underline underline-offset-2">
                            {copied === r.studentId ? "Copied ✓" : "Copy"}
                          </button>
                          <Link href={studentHref[r.studentId]} className="text-xs underline underline-offset-2">
                            Review
                          </Link>
                          <button
                            type="button"
                            onClick={() => toggleModel(r)}
                            disabled={modelBusy === r.studentId}
                            title="Future drafts are written to read like the comments you mark as models"
                            className={`text-xs underline underline-offset-2 disabled:opacity-60 ${r.isModel ? "font-semibold text-emerald-700" : ""}`}
                          >
                            {modelBusy === r.studentId ? "Saving…" : r.isModel ? "Model ✓" : "Use as model"}
                          </button>
                        </div>
                      </>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
