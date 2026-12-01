"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/**
 * Matches the marking notes already on file to the fixed targets, a batch at a
 * time, so it can be stopped and run again. New papers are matched when they go
 * through "Sort the mistakes"; this is for the ones saved before targets existed.
 */
export function MatchMistakesPanel({ remaining }: { remaining: number }) {
  const router = useRouter();
  const [running, setRunning] = useState(false);
  const [left, setLeft] = useState(remaining);
  const [note, setNote] = useState<string | null>(null);

  async function run() {
    setRunning(true);
    setNote(null);
    let current = left;
    try {
      // Stops when nothing is left, or when a batch matches nothing (so it cannot loop forever).
      for (let guard = 0; guard < 60 && current > 0; guard++) {
        const res = await fetch("/api/targets/match", { method: "POST" });
        const body = (await res.json()) as { matched?: number; remaining?: number; error?: string };
        if (!res.ok) throw new Error(body.error ?? `Request failed (${res.status})`);
        current = body.remaining ?? 0;
        setLeft(current);
        if (!body.matched) {
          setNote("Some notes could not be matched this time. Run it again to retry them.");
          break;
        }
      }
      if (current === 0) setNote("All saved mistakes are matched to targets.");
      router.refresh();
    } catch (e) {
      setNote(e instanceof Error ? e.message : "Could not match the mistakes.");
    } finally {
      setRunning(false);
    }
  }

  if (left === 0 && !note) return null;

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4">
      <div className="min-w-0 flex-1 text-sm text-slate-800">
        {left > 0 ? (
          <>
            <span className="font-medium">
              {left} saved mistake{left === 1 ? "" : "s"} not matched to a target yet.
            </span>{" "}
            <span className="text-slate-600">
              Each keeps its note and gains a target. Nothing is re-marked.
            </span>
          </>
        ) : (
          <span className="font-medium">{note}</span>
        )}
        {left > 0 && note && <p className="mt-1 text-xs text-slate-600">{note}</p>}
      </div>
      {left > 0 && (
        <button
          onClick={run}
          disabled={running}
          className="shrink-0 rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
        >
          {running ? `Matching... ${left} left` : "Match saved mistakes to targets"}
        </button>
      )}
    </div>
  );
}
