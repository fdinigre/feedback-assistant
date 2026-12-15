import "server-only";

import { getDb } from "@/lib/db";
import type { AssessmentRow } from "@/lib/types";

/**
 * Versions of one points test (Financial Math): the same questions, numbers and
 * points on every paper, with some items — mostly the multiple choice — changed
 * between Version A, B and C. One assessment holds them all:
 *
 * - the assessment lists its versions (assessments.versions, JSON TestVersion[]);
 *   the first is read from the blank test as usual, the others carry their own
 *   blank paper so the key can be proposed for them;
 * - each paper says which version it is (submissions.version), read off the paper
 *   or set by hand on the Upload page;
 * - the answer key is shared, with a version's own key for any question that
 *   differs (worked_solutions.version; NULL = every version). listWorkedSolutions
 *   leaves the version rows out, so nothing that predates versions sees them.
 *
 * An assessment with no versions (every other one) is untouched.
 */
export type TestVersion = {
  /** "A", "B", "C" — as printed on the paper. */
  label: string;
  /** Stored path of this version's blank paper. Unused for the first version, whose paper is the blank test. */
  paperFile: string | null;
};

export type VersionSolutionRow = {
  id: number;
  assessment_id: number;
  question_id: number;
  version: string;
  content: string;
};

/** "a, B ,c" or "A B C" → ["A", "B", "C"]: trimmed, upper-cased, no repeats, at most 8. */
export function parseVersionLabels(text: string): string[] {
  const seen = new Set<string>();
  for (const raw of text.split(/[\s,;/]+/)) {
    const label = raw.trim().toUpperCase().slice(0, 12);
    if (label) seen.add(label);
  }
  return [...seen].slice(0, 8);
}

function parseVersions(raw: string | null | undefined): TestVersion[] {
  if (!raw) return [];
  try {
    const value = JSON.parse(raw) as unknown;
    if (!Array.isArray(value)) return [];
    return value
      .map((v) => ({
        label: typeof v?.label === "string" ? v.label : "",
        paperFile: typeof v?.paperFile === "string" ? v.paperFile : null,
      }))
      .filter((v) => v.label !== "");
  } catch {
    return [];
  }
}

/** The assessment's versions, in order; [] = this test has no versions. */
export function getVersions(assessmentId: number): TestVersion[] {
  const row = getDb().prepare("SELECT versions FROM assessments WHERE id = ?").get(assessmentId) as
    | { versions: string | null }
    | undefined;
  return parseVersions(row?.versions);
}

/** Writes the version list; [] turns versions off. Papers and keys already set for a kept label stay. */
export function setVersions(assessmentId: number, versions: TestVersion[]): void {
  getDb()
    .prepare("UPDATE assessments SET versions = ? WHERE id = ?")
    .run(versions.length > 0 ? JSON.stringify(versions) : null, assessmentId);
}

/** The blank paper for one version: the blank test for the first, its own upload for the rest. */
export function versionPaper(
  assessment: Pick<AssessmentRow, "paper_file">,
  versions: TestVersion[],
  label: string
): string | null {
  const index = versions.findIndex((v) => v.label === label);
  if (index < 0) return null;
  return index === 0 ? assessment.paper_file : versions[index].paperFile;
}

export function getSubmissionVersion(submissionId: number): string | null {
  const row = getDb().prepare("SELECT version FROM submissions WHERE id = ?").get(submissionId) as
    | { version: string | null }
    | undefined;
  return row?.version ?? null;
}

export function setSubmissionVersion(submissionId: number, label: string | null): void {
  getDb().prepare("UPDATE submissions SET version = ? WHERE id = ?").run(label, submissionId);
}

/** Every paper's version for one assessment, by submission id (only those set). */
export function submissionVersions(assessmentId: number): Map<number, string> {
  const rows = getDb()
    .prepare("SELECT id, version FROM submissions WHERE assessment_id = ? AND version IS NOT NULL")
    .all(assessmentId) as { id: number; version: string }[];
  return new Map(rows.map((r) => [r.id, r.version]));
}

/** The version-specific answer-key entries (shared ones come from listWorkedSolutions). */
export function listVersionSolutions(assessmentId: number): VersionSolutionRow[] {
  return getDb()
    .prepare(
      `SELECT id, assessment_id, question_id, version, content FROM worked_solutions
        WHERE assessment_id = ? AND version IS NOT NULL AND question_id IS NOT NULL ORDER BY id`
    )
    .all(assessmentId) as VersionSolutionRow[];
}

/** Writes one question's key for one version. Empty text removes it, so the shared key applies again. */
export function saveVersionSolution(assessmentId: number, questionId: number, version: string, content: string): void {
  const db = getDb();
  const existing = db
    .prepare("SELECT id FROM worked_solutions WHERE assessment_id = ? AND question_id = ? AND version = ?")
    .get(assessmentId, questionId, version) as { id: number } | undefined;
  if (!content.trim()) {
    if (existing) db.prepare("DELETE FROM worked_solutions WHERE id = ?").run(existing.id);
    return;
  }
  if (existing) {
    db.prepare("UPDATE worked_solutions SET content = ? WHERE id = ?").run(content, existing.id);
  } else {
    db.prepare(
      "INSERT INTO worked_solutions (assessment_id, question_id, version, content) VALUES (?, ?, ?, ?)"
    ).run(assessmentId, questionId, version, content);
  }
}

/**
 * The per-question key a paper of this version is marked against: the shared
 * key, with this version's own entry in its place wherever there is one.
 */
export function keyForVersion(
  assessmentId: number,
  shared: Map<number, string>,
  version: string
): Map<number, string> {
  const key = new Map(shared);
  for (const row of listVersionSolutions(assessmentId)) {
    if (row.version === version && row.content.trim()) key.set(row.question_id, row.content);
  }
  return key;
}

/**
 * Each version's own whole key (the teacher's uploaded key file for that version,
 * as text), by label. Stored as a whole-assessment entry carrying the version.
 */
export function listVersionKeys(assessmentId: number): Map<string, string> {
  const rows = getDb()
    .prepare(
      `SELECT version, content FROM worked_solutions
        WHERE assessment_id = ? AND version IS NOT NULL AND question_id IS NULL ORDER BY id`
    )
    .all(assessmentId) as { version: string; content: string }[];
  return new Map(rows.filter((r) => r.content.trim()).map((r) => [r.version, r.content]));
}

/** Writes one version's whole key; empty text removes it. */
export function saveVersionKey(assessmentId: number, version: string, content: string): void {
  const db = getDb();
  const existing = db
    .prepare("SELECT id FROM worked_solutions WHERE assessment_id = ? AND question_id IS NULL AND version = ?")
    .get(assessmentId, version) as { id: number } | undefined;
  if (!content.trim()) {
    if (existing) db.prepare("DELETE FROM worked_solutions WHERE id = ?").run(existing.id);
    return;
  }
  if (existing) db.prepare("UPDATE worked_solutions SET content = ? WHERE id = ?").run(content, existing.id);
  else
    db.prepare("INSERT INTO worked_solutions (assessment_id, question_id, version, content) VALUES (?, NULL, ?, ?)").run(
      assessmentId,
      version,
      content
    );
}
