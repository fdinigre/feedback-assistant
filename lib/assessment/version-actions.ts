"use server";

import fs from "node:fs";
import path from "node:path";
import { revalidatePath } from "next/cache";

import { getAssessment, getSubmission, listSubmissions } from "@/lib/db/queries";
import { detectPaperVersion } from "@/lib/pipeline/paper-version";
import { isFmTest } from "./course";
import { toStoredPath } from "./file-paths";
import { syncAssessmentStatus } from "./completeness";
import { extractWorkedSolutionsVision, extractWorkedSolutionText } from "./paper-extract";
import {
  getVersions,
  parseVersionLabels,
  saveVersionKey,
  saveVersionSolution,
  setSubmissionVersion,
  setVersions,
  type TestVersion,
} from "./versions";

function refresh(assessmentId: number): void {
  revalidatePath(`/assessments/${assessmentId}/setup`);
  revalidatePath(`/assessments/${assessmentId}/submissions`);
  revalidatePath(`/assessments/${assessmentId}`);
}

export type VersionsFormState = { error: string | null; saved?: boolean };

/**
 * Turns versions on (with their labels), changes the labels, or turns them off.
 * Only a points test has versions. A label kept keeps its uploaded paper.
 */
export async function saveVersionsAction(_prev: VersionsFormState, formData: FormData): Promise<VersionsFormState> {
  const assessmentId = Number(formData.get("assessmentId"));
  const assessment = getAssessment(assessmentId);
  if (!assessment) return { error: "Assessment not found." };
  if (!isFmTest(assessment)) return { error: "Only points tests can have versions." };

  if (formData.get("off") === "1") {
    setVersions(assessmentId, []);
    refresh(assessmentId);
    return { error: null, saved: true };
  }
  const labels = parseVersionLabels(String(formData.get("labels") ?? ""));
  if (labels.length < 2) return { error: "Name at least two versions, for example A, B, C." };
  const before = new Map(getVersions(assessmentId).map((v) => [v.label, v.paperFile] as const));
  const next: TestVersion[] = labels.map((label) => ({ label, paperFile: before.get(label) ?? null }));
  setVersions(assessmentId, next);
  refresh(assessmentId);
  return { error: null, saved: true };
}

export type VersionPaperState = { error: string | null; saved?: boolean };

/** Uploads the blank paper for one version after the first (the first is the blank test). */
export async function uploadVersionPaperAction(_prev: VersionPaperState, formData: FormData): Promise<VersionPaperState> {
  const assessmentId = Number(formData.get("assessmentId"));
  const label = String(formData.get("label") ?? "");
  const versions = getVersions(assessmentId);
  const index = versions.findIndex((v) => v.label === label);
  if (index < 1) return { error: "That version is not on this test." };
  const file = formData.get("paper");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a PDF or Word file first." };
  const name = file.name.toLowerCase();
  if (!name.endsWith(".pdf") && !name.endsWith(".docx")) return { error: "Only PDF or Word (.docx) files are supported." };

  const dir = path.join(process.cwd(), "data", "papers", String(assessmentId));
  fs.mkdirSync(dir, { recursive: true });
  const safe = label.replace(/[^A-Za-z0-9]/g, "_");
  for (const existing of fs.readdirSync(dir)) {
    if (existing.startsWith(`version-${safe}.`)) fs.rmSync(path.join(dir, existing));
  }
  const dest = path.join(dir, `version-${safe}${path.extname(name) || ".pdf"}`);
  fs.writeFileSync(dest, Buffer.from(await file.arrayBuffer()));
  versions[index] = { ...versions[index], paperFile: toStoredPath(dest) };
  setVersions(assessmentId, versions);
  refresh(assessmentId);
  return { error: null, saved: true };
}

/** One question's key for one version; empty text means the shared key applies. */
export async function saveVersionSolutionAction(
  assessmentId: number,
  questionId: number,
  version: string,
  formData: FormData
): Promise<void> {
  saveVersionSolution(assessmentId, questionId, version, String(formData.get("content") ?? ""));
  refresh(assessmentId);
}

/** Sets (or clears, with "") which version one paper is. */
export async function setSubmissionVersionAction(submissionId: number, formData: FormData): Promise<void> {
  const submission = getSubmission(submissionId);
  if (!submission) return;
  const value = String(formData.get("version") ?? "");
  const labels = getVersions(submission.assessment_id).map((v) => v.label);
  setSubmissionVersion(submissionId, labels.includes(value) ? value : null);
  refresh(submission.assessment_id);
  revalidatePath(`/submissions/${submissionId}`);
}

export type DetectVersionsState = { error: string | null; read?: number; unread?: number };

/** Reads the version off every paper that has none yet. */
export async function detectVersionsAction(_prev: DetectVersionsState, formData: FormData): Promise<DetectVersionsState> {
  const assessmentId = Number(formData.get("assessmentId"));
  if (getVersions(assessmentId).length === 0) return { error: "This test has no versions." };
  const papers = listSubmissions(assessmentId).filter((s) => s.status !== "absent" && (s.page_count ?? 0) > 0);
  let read = 0;
  let unread = 0;
  try {
    const results = await Promise.all(papers.map((s) => detectPaperVersion(s.id).catch(() => null)));
    for (const r of results) {
      if (r) read++;
      else unread++;
    }
  } finally {
    refresh(assessmentId);
  }
  return { error: null, read, unread };
}

export type VersionKeyState = { error: string | null; chars?: number; usedVision?: boolean };

/**
 * Uploads one version's answer key (PDF read with AI vision, Word read as text)
 * into that version's key box. "Propose answer key" then uses it as the authority
 * for that version's questions.
 */
export async function uploadVersionKeyAction(_prev: VersionKeyState, formData: FormData): Promise<VersionKeyState> {
  const assessmentId = Number(formData.get("assessmentId"));
  const label = String(formData.get("label") ?? "");
  if (!getVersions(assessmentId).some((v) => v.label === label)) return { error: "That version is not on this test." };
  const file = formData.get("key");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a PDF or Word file first." };
  const name = file.name.toLowerCase();
  const isPdf = name.endsWith(".pdf");
  if (!isPdf && !name.endsWith(".docx")) return { error: "Only PDF or Word (.docx) files are supported." };

  const dir = path.join(process.cwd(), "data", "papers", String(assessmentId));
  fs.mkdirSync(dir, { recursive: true });
  const safe = label.replace(/[^A-Za-z0-9]/g, "_");
  for (const existing of fs.readdirSync(dir)) {
    if (existing.startsWith(`key-${safe}.`)) fs.rmSync(path.join(dir, existing));
  }
  const dest = path.join(dir, `key-${safe}${path.extname(name) || ".pdf"}`);
  let text: string;
  try {
    fs.writeFileSync(dest, Buffer.from(await file.arrayBuffer()));
    const stored = toStoredPath(dest);
    text = isPdf
      ? await extractWorkedSolutionsVision(stored, path.join(dir, `key-${safe}-pages`))
      : await extractWorkedSolutionText(stored);
  } catch (err) {
    return { error: (err as Error).message };
  }
  if (!text.trim()) return { error: "Nothing could be read from that file. Paste the key into the box instead." };
  saveVersionKey(assessmentId, label, text);
  syncAssessmentStatus(assessmentId);
  refresh(assessmentId);
  return { error: null, chars: text.length, usedVision: isPdf };
}

/** Saves one version's key box as typed or edited. */
export async function saveVersionKeyTextAction(assessmentId: number, label: string, formData: FormData): Promise<void> {
  saveVersionKey(assessmentId, label, String(formData.get("content") ?? ""));
  syncAssessmentStatus(assessmentId);
  refresh(assessmentId);
}
