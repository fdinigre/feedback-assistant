"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { MathState } from "@/lib/ia/feedback-state";
import type { ClassJob, ClassRun } from "@/lib/ia/class-run-core";

/** Where one student's draft feedback stands, for the class table and its run buttons. */
export type ClassFeedbackRow = {
  studentId: number;
  name: string;
  explorationId: number | null;
  draftAt: string | null; // latest draft upload
  feedbackAt: string | null; // latest draft feedback (with criteria)
  mathDone: boolean; // the latest draft has a math check
  mathState: MathState; // whether the feedback was written with the current math check
  finalAt: string | null; // latest final upload
  marksAt: string | null; // latest final marks
  marksApproved: boolean; // those marks were approved
};

/** Final marks made for the final that is uploaded now. */
export function finalMarked(r: ClassFeedbackRow): boolean {
  return !!r.finalAt && !!r.marksAt && r.marksAt >= r.finalAt;
}

/** Feedback newer than the draft and written with the current math check. */
export function upToDate(r: ClassFeedbackRow): boolean {
  return !!r.draftAt && !!r.feedbackAt && r.feedbackAt >= r.draftAt && r.mathState === "ok";
}

const POLL_MS = 3000;

/**
 * A class-wide run of draft feedback: everything, or one step only, for a list of
 * students, two at a time. The run happens in the app's server, so the page can be
 * left or reloaded: this picks the run up again and follows its progress. Stop lets
 * the ones already running finish and starts no more. Only one class run at a time.
 */
export function useClassRun(classId: number) {
  const router = useRouter();
  const [run, setRun] = useState<ClassRun | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const wasRunning = useRef(false);

  const running = run && !run.finishedAt ? run : null;
  const mine = run && run.classId === classId ? run : null;

  // Picks up a run already going (started earlier, or from another tab), and
  // follows it while it runs; refreshes the page data once it finishes.
  useEffect(() => {
    let alive = true;
    let timer: number | undefined;
    async function poll() {
      try {
        const res = await fetch("/api/ia/class-run", { cache: "no-store" });
        const json = await res.json();
        if (!alive) return;
        const r = (json.run ?? null) as ClassRun | null;
        setRun(r);
        const nowRunning = !!r && !r.finishedAt;
        if (wasRunning.current && !nowRunning) router.refresh();
        wasRunning.current = nowRunning;
        if (nowRunning) timer = window.setTimeout(poll, POLL_MS);
      } catch {
        if (alive) timer = window.setTimeout(poll, POLL_MS * 2);
      }
    }
    if (busy || running || run === null) void poll();
    return () => {
      alive = false;
      if (timer) window.clearTimeout(timer);
    };
    // Re-arm only when a run starts or stops, not on every progress update.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!running, busy]);

  async function start(job: ClassJob, list: ClassFeedbackRow[]) {
    if (list.length === 0) return;
    setBusy(true);
    setMessage(null);
    try {
      const res = await fetch("/api/ia/class-run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "start", classId, job, explorationIds: list.map((r) => r.explorationId) }),
      });
      const json = await res.json().catch(() => null);
      if (json?.run) setRun(json.run);
      if (!res.ok) setMessage(json?.error ?? `Could not start (${res.status}).`);
      else wasRunning.current = true;
    } catch {
      setMessage("Network error — could not reach the app.");
    } finally {
      setBusy(false);
    }
  }

  async function stop() {
    const res = await fetch("/api/ia/class-run", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "stop" }),
    });
    const json = await res.json().catch(() => null);
    if (json?.run) setRun(json.run);
    setMessage("Stopping — the students already being worked on will finish first.");
  }

  return {
    /** A run under way, in this class or another. */
    running,
    /** The latest run of this class, under way or finished. */
    mine,
    otherClassRunning: !!running && running.classId !== classId,
    busy,
    message,
    start,
    stop,
  };
}
