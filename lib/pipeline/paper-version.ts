import "server-only";

import path from "node:path";

import { getAssessment, getSubmission } from "@/lib/db/queries";
import { getSubmissionVersion, getVersions, setSubmissionVersion } from "@/lib/assessment/versions";
import { getForbiddenNames } from "@/lib/pipeline/guards";
import { runClaudeJson } from "@/lib/pipeline/run";
import { pageImagesToSend } from "@/lib/pipeline/transcribe";

const PAGES_ROOT = path.join(process.cwd(), "data", "pages");

/**
 * Reads which version of the test a paper is ("Version B") from its first page,
 * for a test that has versions, and records it. Only page 1 is sent, masked as
 * transcription sends it. A label that is not one of the test's versions, or
 * no label at all, leaves the paper unset for the teacher to choose.
 *
 * Returns the paper's version afterwards (null = still unset).
 */
export async function detectPaperVersion(submissionId: number): Promise<string | null> {
  const already = getSubmissionVersion(submissionId);
  if (already) return already;
  const submission = getSubmission(submissionId);
  if (!submission || submission.status === "absent" || (submission.page_count ?? 0) === 0) return null;
  const assessment = getAssessment(submission.assessment_id);
  if (!assessment) return null;
  const labels = getVersions(assessment.id).map((v) => v.label);
  if (labels.length === 0) return null;

  let firstPage: string | undefined;
  try {
    firstPage = pageImagesToSend(path.join(PAGES_ROOT, String(submission.id)), [], !assessment.no_name_mask)[0];
  } catch {
    return null; // no mask yet, or pages not rendered: the teacher sets it by hand
  }
  if (!firstPage) return null;

  const parsed = await runClaudeJson<{ version?: unknown }>({
    purpose: "paper-version",
    prompt: `This is the first page of a student's mathematics test. The test was printed in several
versions, labelled ${labels.map((l) => `"${l}"`).join(", ")}. Find the version label printed on the page
(for example "Version ${labels[1] ?? labels[0]}", "Form ${labels[0]}", or a letter in the header or footer).
Read only what is PRINTED; ignore anything handwritten. If no version label is printed, answer null.

Return ONLY strict JSON, no prose: { "version": "<one of ${labels.join(", ")}>" } or { "version": null }`,
    imagePaths: [firstPage],
    forbiddenNames: getForbiddenNames(assessment.class_id ?? undefined),
  });
  const read = typeof parsed?.version === "string" ? parsed.version.trim().toUpperCase() : "";
  const label = labels.find((l) => l.toUpperCase() === read) ?? null;
  if (label) setSubmissionVersion(submissionId, label);
  return label;
}
