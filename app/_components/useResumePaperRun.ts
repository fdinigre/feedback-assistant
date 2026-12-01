"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";

/** A step as the server records it (lib/runs/registry.ts). */
export type ServerStage = "transcribe" | "grade" | "report" | "errorTags";

/**
 * When a paper's page opens while one of its steps is still running on the server
 * (started from this page earlier, or from the class run), shows that step's button
 * as running — so it is not pressed twice — and refreshes the page when it is done.
 * `toLocal` turns the server's step into the page's own name for it (null: not shown here).
 */
export function useResumePaperRun<T extends string>(
  submissionId: number,
  running: T | null,
  setRunning: (value: T | null) => void,
  toLocal: (stage: ServerStage) => T | null
): void {
  const router = useRouter();
  const resumed = useRef(false);
  const toLocalRef = useRef(toLocal);
  toLocalRef.current = toLocal;

  useEffect(() => {
    // The page's own click is followed by its own request; only a step it did not start is picked up.
    if (running !== null && !resumed.current) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function tick() {
      const json = (await fetch(`/api/runs?submissionId=${submissionId}`, { cache: "no-store" })
        .then((r) => r.json())
        .catch(() => null)) as { stages?: ServerStage[] } | null;
      if (cancelled) return;
      const local = (json?.stages ?? []).map((s) => toLocalRef.current(s)).find((s): s is T => s !== null) ?? null;
      if (local) {
        resumed.current = true;
        setRunning(local);
        timer = setTimeout(tick, 2500);
      } else if (resumed.current) {
        resumed.current = false;
        setRunning(null);
        router.refresh();
      }
    }
    void tick();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
    // Re-checked when the page's own run ends, in case another one started meanwhile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [submissionId, running === null]);
}
