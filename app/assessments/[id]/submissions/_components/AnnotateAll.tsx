"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

/**
 * Writes the margin comments for every marked paper that has none yet, one paper
 * at a time, and offers the annotated papers as one download. Papers that already
 * have comments are left alone, so her edits are never written over from here.
 */
export function AnnotateAll({
  assessmentId,
  waiting,
  annotated,
}: {
  assessmentId: number;
  /** Marked papers with scans and no comments yet. */
  waiting: { submissionId: number; studentName: string }[];
  /** How many papers already have comments. */
  annotated: number;
}) {
  const router = useRouter();
  const [progress, setProgress] = useState<{ done: number; total: number; name: string } | null>(null);
  const [failed, setFailed] = useState<string[]>([]);
  const [finished, setFinished] = useState<number | null>(null);

  async function run() {
    setFailed([]);
    setFinished(null);
    let ok = 0;
    for (let i = 0; i < waiting.length; i++) {
      const paper = waiting[i];
      setProgress({ done: i, total: waiting.length, name: paper.studentName });
      try {
        const res = await fetch("/api/pipeline/annotate", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ submissionId: paper.submissionId }),
        });
        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error ?? "failed");
        }
        ok++;
      } catch (err) {
        setFailed((f) => [...f, `${paper.studentName}: ${err instanceof Error ? err.message : String(err)}`]);
      }
    }
    setProgress(null);
    setFinished(ok);
    router.refresh();
  }

  if (waiting.length === 0 && annotated === 0) return null;
  return (
    <div className="mt-3 rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm font-medium text-slate-700">Annotated papers:</span>
        {waiting.length > 0 && (
          <button
            type="button"
            onClick={run}
            disabled={progress !== null}
            aria-busy={progress !== null}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100 disabled:opacity-50"
          >
            {progress
              ? `Writing comments… ${progress.done + 1} of ${progress.total} (${progress.name})`
              : `Write the comments for ${waiting.length} paper${waiting.length === 1 ? "" : "s"}`}
          </button>
        )}
        {annotated > 0 && (
          <a
            href={`/api/export/assessment/${assessmentId}/annotated`}
            className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100"
          >
            Download {annotated} annotated paper{annotated === 1 ? "" : "s"} (.zip)
          </a>
        )}
        {finished !== null && <span className="text-sm text-green-700">Comments written for {finished} ✓</span>}
      </div>
      <p className="mt-2 text-xs text-slate-600">
        Each student&rsquo;s own paper with a short comment beside each question. Writing takes a minute or two per
        paper; keep this page open until it finishes. Read and edit a paper&rsquo;s comments on its review page.
      </p>
      {failed.length > 0 && (
        <ul className="mt-2 list-disc pl-5 text-xs text-red-700">
          {failed.map((f) => (
            <li key={f}>{f}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
