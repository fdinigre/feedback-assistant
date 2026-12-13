"use client";

import { useMemo, useState } from "react";

// Kept in step with lib/annotate/annotated-paper.ts (that file pulls in the PDF
// library, which must not be loaded in the browser).
type Kind = "ok" | "improve" | "wrong";
type Annotation = { id: string; questionNumber: string; page: number; y: number; kind: Kind; comment: string };
// Kept in step with SummaryView in lib/annotate/summary.ts.
type Summary = { rows: { criterion: string; strand: string; label: string; level: string; why: string }[]; comment: string };

const KIND: Record<Kind, { hex: string; mark: string; label: string }> = {
  ok: { hex: "#17803a", mark: "✓", label: "Right" },
  improve: { hex: "#b56905", mark: "→", label: "To improve" },
  wrong: { hex: "#c21f1f", mark: "✗", label: "Wrong" },
};

const BUTTON = "rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100 disabled:opacity-50";

/**
 * The annotated copy of this paper: the scan with a short comment beside each
 * question. The comments are written by the AI from the marking on record, then
 * hers to edit, move and remove before she downloads the PDF. A Criterion B or D
 * paper also ends with a strand table and an overall comment, drafted in the same
 * call and edited here.
 */
export function AnnotatedPaperPanel({
  submissionId,
  pageCount,
  initial,
  initialSummary,
  blocked,
}: {
  submissionId: number;
  pageCount: number;
  /** The saved comments; null when none have been written yet. */
  initial: Annotation[] | null;
  /** The end-of-paper summary, for a Criterion B or D paper that has one. */
  initialSummary: Summary | null;
  /** Why this paper cannot be annotated yet, or null. */
  blocked: string | null;
}) {
  const [rows, setRows] = useState<Annotation[] | null>(initial);
  const [summary, setSummary] = useState<Summary | null>(initialSummary);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState<"write" | "save" | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmRewrite, setConfirmRewrite] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [page, setPage] = useState(1);

  const ordered = useMemo(() => [...(rows ?? [])].sort((a, b) => a.page - b.page || a.y - b.y), [rows]);
  const active = rows?.find((r) => r.id === activeId) ?? null;

  function change(id: string, patch: Partial<Annotation>) {
    setRows((rs) => (rs ?? []).map((r) => (r.id === id ? { ...r, ...patch } : r)));
    setDirty(true);
    setNote(null);
  }

  function changeSummary(next: Summary) {
    setSummary(next);
    setDirty(true);
    setNote(null);
  }

  async function write() {
    setBusy("write");
    setError(null);
    setNote(null);
    setConfirmRewrite(false);
    try {
      const res = await fetch("/api/pipeline/annotate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissionId }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error ?? "Could not write the comments.");
      const got = (await (await fetch(`/api/review/annotations?submissionId=${submissionId}`)).json()) as {
        annotations: Annotation[] | null;
        summary: Summary | null;
      };
      setRows(got.annotations ?? []);
      setSummary(got.summary ?? null);
      setDirty(false);
      setActiveId(null);
      setNote("Comments written ✓ Read them through before you download.");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function save(): Promise<boolean> {
    setBusy("save");
    setError(null);
    try {
      const res = await fetch("/api/review/annotations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submissionId,
          annotations: rows ?? [],
          summary: summary && {
            whys: summary.rows.map((r) => ({ criterion: r.criterion, strand: r.strand, why: r.why })),
            comment: summary.comment,
          },
        }),
      });
      const data = (await res.json()) as { annotations?: Annotation[]; error?: string };
      if (!res.ok || !data.annotations) throw new Error(data.error ?? "Could not save the comments.");
      setRows(data.annotations);
      setDirty(false);
      setNote("Saved ✓");
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      return false;
    } finally {
      setBusy(null);
    }
  }

  async function download() {
    if (dirty && !(await save())) return;
    // A file download, not a page of the app.
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = `/api/export/submission/${submissionId}/annotated`;
  }

  function add() {
    const id = `t${Date.now()}`;
    setRows((rs) => [...(rs ?? []), { id, questionNumber: "", page, y: 0.5, kind: "improve", comment: "" }]);
    setActiveId(id);
    setDirty(true);
    setNote(null);
  }

  /** A click on the page moves the chosen comment to that height on that page. */
  function place(e: React.MouseEvent<HTMLDivElement>) {
    if (!active) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    change(active.id, { page, y: Math.round(y * 1000) / 1000 });
  }

  const has = rows !== null && rows.length > 0;

  return (
    <section id="annotated" className="look-panel scroll-mt-4 rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="text-lg font-semibold">Annotated paper</h2>
      <p className="mt-1 max-w-3xl text-sm text-slate-600">
        The student&rsquo;s own paper with a short comment in the margin beside each question, to download and hand
        back. The comments are written from the marking above; nothing is marked again. You can change, move or
        remove any of them before downloading.
      </p>

      {blocked ? (
        <p className="mt-3 text-sm text-slate-600">{blocked}</p>
      ) : (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {confirmRewrite ? (
            <>
              <span className="text-sm text-slate-700">This replaces the comments below, your changes included.</span>
              <button type="button" onClick={write} className={BUTTON}>
                Yes, write them again
              </button>
              <button type="button" onClick={() => setConfirmRewrite(false)} className={BUTTON}>
                Keep these
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => (has ? setConfirmRewrite(true) : write())}
              disabled={busy !== null}
              aria-busy={busy === "write"}
              className={has ? BUTTON : "rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"}
            >
              {busy === "write" ? "Writing the comments… (a minute or two)" : has ? "Write the comments again" : "Write the comments"}
            </button>
          )}
          {has && (
            <>
              <button type="button" onClick={save} disabled={busy !== null || !dirty} className={BUTTON}>
                {busy === "save" ? "Saving…" : "Save changes"}
              </button>
              <button
                type="button"
                onClick={download}
                disabled={busy !== null}
                className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
              >
                Download annotated paper (PDF)
              </button>
            </>
          )}
          {note && <span className="text-sm text-green-700">{note}</span>}
          {dirty && !note && <span className="text-sm text-amber-700">Changes not saved yet</span>}
        </div>
      )}
      {error && <p className="mt-2 text-sm text-red-700">{error}</p>}

      {rows !== null && !blocked && (
        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <div className="space-y-2">
            {ordered.length === 0 && <p className="text-sm text-slate-600">No comments. Add one, or write them again.</p>}
            {ordered.map((r, i) => {
              const firstOfPage = i === 0 || ordered[i - 1].page !== r.page;
              return (
                <div key={r.id}>
                  {firstOfPage && <h3 className="mb-1 mt-3 text-xs font-semibold uppercase tracking-wide text-slate-600">Page {r.page}</h3>}
                  <div
                    onFocus={() => {
                      setActiveId(r.id);
                      setPage(r.page);
                    }}
                    onClick={() => {
                      setActiveId(r.id);
                      setPage(r.page);
                    }}
                    className={`flex flex-wrap items-start gap-2 rounded-md border p-2 ${r.id === activeId ? "border-slate-900 bg-slate-50" : "border-slate-200"}`}
                    style={{ borderLeftWidth: 4, borderLeftColor: KIND[r.kind].hex }}
                  >
                    <label className="text-xs text-slate-600">
                      <span className="sr-only">Question</span>
                      <input
                        value={r.questionNumber}
                        onChange={(e) => change(r.id, { questionNumber: e.target.value })}
                        placeholder="Q"
                        aria-label="Question"
                        className="w-14 rounded border border-slate-300 px-1.5 py-1 text-sm"
                      />
                    </label>
                    <select
                      value={r.kind}
                      onChange={(e) => change(r.id, { kind: e.target.value as Kind })}
                      aria-label="Kind of comment"
                      className="rounded border border-slate-300 px-1.5 py-1 text-sm"
                      style={{ color: KIND[r.kind].hex }}
                    >
                      {(Object.keys(KIND) as Kind[]).map((k) => (
                        <option key={k} value={k}>
                          {KIND[k].mark} {KIND[k].label}
                        </option>
                      ))}
                    </select>
                    <textarea
                      value={r.comment}
                      onChange={(e) => change(r.id, { comment: e.target.value })}
                      rows={r.comment.length > 70 ? 3 : 1}
                      aria-label="Comment for the student"
                      className="min-w-48 flex-1 rounded border border-slate-300 px-2 py-1 text-sm"
                    />
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setRows((rs) => (rs ?? []).filter((x) => x.id !== r.id));
                        setDirty(true);
                        setNote(null);
                      }}
                      className="rounded border border-slate-300 px-2 py-1 text-xs text-slate-700 hover:bg-slate-100"
                    >
                      Remove
                    </button>
                  </div>
                </div>
              );
            })}
            <button type="button" onClick={add} className={`${BUTTON} mt-2`}>
              Add a comment on page {page}
            </button>
          </div>

          <div>
            <div className="flex flex-wrap items-center gap-1">
              {Array.from({ length: pageCount }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => setPage(n)}
                  aria-pressed={n === page}
                  className={`rounded border px-2 py-0.5 text-xs ${n === page ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 hover:bg-slate-100"}`}
                >
                  {n}
                </button>
              ))}
            </div>
            <p className="mt-1 text-xs text-slate-600">
              {active
                ? "Click the page where this answer starts to point the comment there."
                : "To move a comment, click it in the list, then click the page where the answer starts."}
            </p>
            <div
              onClick={place}
              className={`relative mt-1 overflow-hidden rounded border border-slate-300 ${active ? "cursor-crosshair" : ""}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={`/api/pages/${submissionId}/${page}`} alt={`Page ${page} of the paper`} className="block w-full select-none" draggable={false} />
              {(rows ?? [])
                .filter((r) => r.page === page)
                .map((r) => (
                  <div
                    key={r.id}
                    className="pointer-events-none absolute right-0 flex items-center"
                    style={{ top: `${r.y * 100}%`, left: r.id === activeId ? 0 : "70%", transform: "translateY(-50%)" }}
                  >
                    <div className="flex-1" style={{ borderTop: `${r.id === activeId ? 2 : 1}px solid ${KIND[r.kind].hex}` }} />
                    <span className="rounded-l px-1 text-[10px] font-semibold text-white" style={{ background: KIND[r.kind].hex }}>
                      {KIND[r.kind].mark} {r.questionNumber}
                    </span>
                  </div>
                ))}
            </div>
          </div>
        </div>
      )}

      {summary && rows !== null && !blocked && (
        <div className="mt-6 border-t border-slate-200 pt-4">
          <h3 className="text-base font-semibold">Summary on the last page</h3>
          <p className="mt-1 max-w-3xl text-sm text-slate-600">
            Printed after the last page of the paper: one row for each strand of the rubric, then your comment. The
            levels come from the rubric ticks above and follow them if you change a tick. The reasons and the comment
            are a draft: change any of them.
          </p>
          <table className="mt-3 w-full max-w-4xl border-collapse text-sm">
            <thead>
              <tr className="bg-slate-100 text-left">
                <th className="border border-slate-300 px-2 py-1 font-semibold">Strand</th>
                <th className="border border-slate-300 px-2 py-1 font-semibold">Level</th>
                <th className="border border-slate-300 px-2 py-1 font-semibold">Why</th>
              </tr>
            </thead>
            <tbody>
              {summary.rows.map((r, i) => (
                <tr key={`${r.criterion}-${r.strand}`}>
                  <td className="border border-slate-300 px-2 py-1 align-top font-medium">{r.label}</td>
                  <td className="whitespace-nowrap border border-slate-300 px-2 py-1 align-top">{r.level}</td>
                  <td className="border border-slate-300 p-1">
                    <textarea
                      value={r.why}
                      onChange={(e) =>
                        changeSummary({
                          ...summary,
                          rows: summary.rows.map((x, n) => (n === i ? { ...x, why: e.target.value } : x)),
                        })
                      }
                      rows={r.why.length > 90 ? 2 : 1}
                      aria-label={`Why, for ${r.label}`}
                      className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <label className="mt-3 block max-w-4xl text-sm font-medium">
            Comments
            <textarea
              value={summary.comment}
              onChange={(e) => changeSummary({ ...summary, comment: e.target.value })}
              rows={4}
              className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm font-normal"
            />
          </label>
        </div>
      )}
    </section>
  );
}
