// Lines read from another page at the teacher's request (lib/pipeline/read-from-page.ts).
// They arrive out of the answer and waiting: she keeps them or removes them, and
// only kept lines are ever marked. Pure (no DB, no AI call).

import type { IllegibleFlag, TranscriptQuestion, TranscriptStep } from "@/lib/types";

export type ReadStep = { text: string; confident: boolean };
export type ReadFlag = { stepIndex: number; note: string };

/** Adds what was read to the end of the question's lines, waiting for the teacher. */
export function appendFromPage(
  t: TranscriptQuestion,
  page: number,
  steps: ReadStep[],
  flags: ReadFlag[]
): TranscriptQuestion {
  const offset = t.steps.length;
  const added: TranscriptStep[] = steps.map((s) => ({
    text: s.text,
    confident: s.confident,
    omitted: true,
    fromPage: page,
    awaitingApproval: true,
  }));
  const illegible: IllegibleFlag[] = flags
    .filter((f) => Number.isInteger(f.stepIndex) && f.stepIndex >= 0 && f.stepIndex < steps.length)
    .map((f) => ({ stepIndex: offset + f.stepIndex, note: f.note }));
  return { ...t, steps: [...t.steps, ...added], illegible: [...t.illegible, ...illegible] };
}

/** The lines still waiting, and the pages they were read from. */
export function waitingFromPage(t: TranscriptQuestion | null | undefined): { count: number; pages: number[] } {
  const waiting = (t?.steps ?? []).filter((s) => s.awaitingApproval);
  return {
    count: waiting.length,
    pages: [...new Set(waiting.map((s) => s.fromPage).filter((p): p is number => typeof p === "number"))].sort(
      (a, b) => a - b
    ),
  };
}

/** How many kept lines came from another page, for saying so under the question. */
export function keptFromPage(t: TranscriptQuestion | null | undefined): { count: number; pages: number[] } {
  const kept = (t?.steps ?? []).filter((s) => typeof s.fromPage === "number" && !s.awaitingApproval);
  return {
    count: kept.length,
    pages: [...new Set(kept.map((s) => s.fromPage as number))].sort((a, b) => a - b),
  };
}

/** The teacher keeps the waiting lines: they join the answer, and say where they came from. */
export function approveFromPage(t: TranscriptQuestion): TranscriptQuestion {
  if (!t.steps.some((s) => s.awaitingApproval)) return t;
  const steps = t.steps.map((s) => {
    if (!s.awaitingApproval) return s;
    const kept: TranscriptStep = { text: s.text, confident: s.confident };
    if (typeof s.fromPage === "number") kept.fromPage = s.fromPage;
    return kept;
  });
  const blank = t.blank ? steps.every((s) => s.text.trim() === "") : t.blank;
  return { ...t, steps, blank };
}

/** The teacher removes the waiting lines: they go, with any unreadable-part flags on them. */
export function rejectFromPage(t: TranscriptQuestion): TranscriptQuestion {
  if (!t.steps.some((s) => s.awaitingApproval)) return t;
  const newIndex = new Map<number, number>();
  const steps: TranscriptStep[] = [];
  t.steps.forEach((s, i) => {
    if (s.awaitingApproval) return;
    newIndex.set(i, steps.length);
    steps.push(s);
  });
  const illegible = t.illegible
    .filter((f) => newIndex.has(f.stepIndex))
    .map((f) => ({ ...f, stepIndex: newIndex.get(f.stepIndex)! }));
  return { ...t, steps, illegible };
}
