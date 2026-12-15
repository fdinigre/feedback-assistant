import "server-only";

import { getAppSetting, getSubmission, listSubmissions, setAppSetting, updateSubmission } from "@/lib/db/queries";
import type { SubmissionRow } from "@/lib/types";
import { withoutWarning } from "@/lib/intake/question-warnings";

const PAGE_COUNT_WARNING_PREFIX = "Has ";
const NAME_MASK_WARNING = "No name mask configured for this assessment — page 1 not masked for AI upload.";

/** Returns the most common value in `counts`, ties broken by the smallest value. Empty input → null. */
export function computeModalPageCount(counts: number[]): number | null {
  if (counts.length === 0) return null;
  const frequency = new Map<number, number>();
  for (const c of counts) {
    frequency.set(c, (frequency.get(c) ?? 0) + 1);
  }
  let best: number | null = null;
  let bestFreq = -1;
  for (const [value, freq] of frequency) {
    if (freq > bestFreq || (freq === bestFreq && (best === null || value < best))) {
      best = value;
      bestFreq = freq;
    }
  }
  return best;
}

export function isPageCountWarning(w: string): boolean {
  return w.startsWith(PAGE_COUNT_WARNING_PREFIX) && w.includes("most of the batch has");
}

/**
 * A note that a name from the class list turned up in what the AI wrote and was
 * replaced before anything was stored. It records something already dealt with, so
 * unlike the other warnings it asks nothing of the teacher.
 */
export function isSettledWarning(w: string): boolean {
  return w.startsWith("Privacy scrub:");
}

/**
 * Where the teacher's "it's fine" for one paper's page count is kept: the count
 * they looked at. A paper whose count changes afterwards is warned about again.
 */
const pageCountOkKey = (submissionId: number) => `page_count_ok:${submissionId}`;

function pageCountAccepted(s: { id: number; page_count: number }): boolean {
  return getAppSetting(pageCountOkKey(s.id)) === String(s.page_count);
}

/**
 * The teacher has checked this paper and its number of pages is right: the
 * warning goes, and it stays gone when the next upload recomputes the warnings.
 */
export function acceptPageCount(submissionId: number): void {
  const s = getSubmission(submissionId);
  if (!s || s.page_count === null || s.page_count === undefined) return;
  setAppSetting(pageCountOkKey(s.id), String(s.page_count));
  const others = (s.warnings ?? []).filter((w) => !isPageCountWarning(w));
  updateSubmission(s.id, { warnings: others.length > 0 ? others : null });
}

/**
 * Recomputes the page-count sanity warning across all non-absent submissions with a
 * known page count in this assessment (spec F: batch intake, page-count sanity check).
 * Only touches the "Has N pages..." warning; other warnings (e.g. missing name mask)
 * are preserved.
 */
export function recomputePageCountWarnings(assessmentId: number): void {
  const submissions = listSubmissions(assessmentId);
  const relevant = submissions.filter(
    (s): s is SubmissionRow & { page_count: number } =>
      s.status !== "absent" && s.page_count !== null && s.page_count !== undefined
  );

  const modal = relevant.length >= 3 ? computeModalPageCount(relevant.map((s) => s.page_count)) : null;

  for (const s of relevant) {
    const others = (s.warnings ?? []).filter((w) => !isPageCountWarning(w));
    const nextWarnings =
      modal !== null && s.page_count !== modal && !pageCountAccepted(s)
        ? [
            ...others,
            `Has ${s.page_count} pages; most of the batch has ${modal} — check for a missing/extra scan page`,
          ]
        : others;

    const changed =
      nextWarnings.length !== (s.warnings ?? []).length ||
      nextWarnings.some((w, i) => w !== (s.warnings ?? [])[i]);
    if (changed) {
      updateSubmission(s.id, { warnings: nextWarnings.length > 0 ? nextWarnings : null });
    }
  }
}

/** Adds (or keeps) the "no name mask configured" warning on a freshly-uploaded submission. */
export function warningsForMissingNameMask(existing: string[] | null): string[] {
  const others = (existing ?? []).filter((w) => w !== NAME_MASK_WARNING);
  return [...others, NAME_MASK_WARNING];
}

/**
 * Drops the "no name mask configured" warning, keeping every other warning.
 * The warning is recorded at upload time, but a mask configured later goes back
 * and masks the already-uploaded scans — at which point the warning is stale and
 * would otherwise claim, wrongly and permanently, that page 1 is unmasked.
 */
export function warningsWithoutMissingNameMask(existing: string[] | null): string[] {
  return (existing ?? []).filter((w) => w !== NAME_MASK_WARNING);
}

/**
 * Clears the stale "no name mask configured" warning from every submission in
 * an assessment. Called after masks are saved and re-applied to earlier uploads.
 */
export function clearMissingNameMaskWarnings(assessmentId: number): void {
  for (const s of listSubmissions(assessmentId)) {
    if (!(s.warnings ?? []).includes(NAME_MASK_WARNING)) continue;
    const next = warningsWithoutMissingNameMask(s.warnings ?? null);
    updateSubmission(s.id, { warnings: next.length > 0 ? next : null });
  }
}

/**
 * Drops the transcription warnings that name one question ("Question 7 not found in
 * scan — possible missing page", "Question 7: transcribed as sub-parts …") from every
 * submission in an assessment. Called when that question is removed or renumbered:
 * the warning was about a question that is no longer there under that number, and
 * would otherwise keep sending the teacher to look for a missing page.
 */
export function dropQuestionWarnings(assessmentId: number, questionNumber: string): void {
  const prefixes = [`Question ${questionNumber} `, `Question ${questionNumber}:`];
  for (const s of listSubmissions(assessmentId)) {
    const warnings = s.warnings ?? [];
    const next = warnings.filter((w) => !prefixes.some((p) => w.startsWith(p)));
    if (next.length === warnings.length) continue;
    updateSubmission(s.id, { warnings: next.length > 0 ? next : null });
  }
}

/**
 * The teacher has looked at this warning and does not need it: it is taken off the
 * paper. A page-count warning is accepted instead, so the next upload, which
 * recomputes those, does not bring it back.
 */
export function dismissWarning(submissionId: number, warning: string): void {
  const s = getSubmission(submissionId);
  if (!s) return;
  if (isPageCountWarning(warning)) {
    acceptPageCount(submissionId);
    return;
  }
  const next = withoutWarning(s.warnings, warning);
  updateSubmission(s.id, { warnings: next.length > 0 ? next : null });
}

/**
 * Groups non-absent, assigned submissions by student_id and returns the set of
 * submission ids that share a student with at least one other submission
 * (spec edge case: two PDFs assigned to the same student).
 */
export function findDuplicateSubmissionIds(submissions: SubmissionRow[]): Set<number> {
  const byStudent = new Map<number, number[]>();
  for (const s of submissions) {
    if (s.status === "absent" || s.student_id === null) continue;
    const list = byStudent.get(s.student_id) ?? [];
    list.push(s.id);
    byStudent.set(s.student_id, list);
  }
  const duplicates = new Set<number>();
  for (const ids of byStudent.values()) {
    if (ids.length > 1) {
      for (const id of ids) duplicates.add(id);
    }
  }
  return duplicates;
}
