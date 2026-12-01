import "server-only";

import { displayStoredPath, resolveStoredPath } from "@/lib/assessment/file-paths";

import { getAssessment, listQuestions } from "@/lib/db/queries";
import { getForbiddenNames } from "@/lib/pipeline/guards";
import { runClaudeJson } from "@/lib/pipeline/run";
import { extractFileText } from "@/lib/assessment/extract-text";

export type CoverTargetsResult = {
  /** Student-facing learning targets found on the cover, verbatim (spec P5). Empty if unreadable. */
  targets: string[];
  /** Proposed question -> target mapping, one entry per question the tool is confident about. */
  mapping: { questionNumber: string; target: string }[];
};

const MAX_COVER_PAGES = 3;
const MAX_COVER_CHARS = 6000;

function buildPrompt(coverText: string, questionNumbers: string[]): string {
  const questionList =
    questionNumbers.length > 0
      ? questionNumbers.map((n) => `- Question ${n}`).join("\n")
      : "(question list not available yet — propose targets only, leave mapping empty)";

  return `You are reading the cover page(s) of an IB Diploma Programme mathematics exam paper to
extract the student-facing learning targets printed there (often under a heading like
"Learning objectives" or "By the end of this assessment you should be able to:").

--- COVER TEXT START ---
${coverText}
--- COVER TEXT END ---

THE ASSESSMENT HAS THESE QUESTIONS:
${questionList}

TASK:
1. Extract each distinct learning target as printed (verbatim, one per line/bullet). If the cover
   has no readable learning targets, return an empty "targets" array — do not invent any.
2. For each question above, if you can confidently tell which target(s) it primarily assesses
   from the question numbers/topics named alongside the targets on the cover, propose ONE target
   string (must exactly match an entry in "targets") for that question. Skip questions you are not
   confident about — omit them from "mapping" rather than guessing.

Return ONLY strict JSON, no prose, no code fences:
{
  "targets": ["<target text>", ...],
  "mapping": [ { "questionNumber": "<string>", "target": "<must match a targets entry>" }, ... ]
}`;
}

/**
 * Given a list of learning targets the teacher typed in, proposes which target each question
 * primarily assesses — by reading the exam paper's question text. Used when the targets were
 * entered manually (so there was no cover extraction to produce a mapping). Returns only the
 * mapping; the caller applies it and the teacher confirms/adjusts each one.
 */
export async function matchTargetsToQuestions(
  assessmentId: number,
  targets: string[]
): Promise<{ questionNumber: string; target: string }[]> {
  const assessment = getAssessment(assessmentId);
  if (!assessment) throw new Error(`match-targets: assessment ${assessmentId} not found`);
  const cleanTargets = targets.map((t) => t.trim()).filter(Boolean);
  if (cleanTargets.length === 0) throw new Error("match-targets: no learning targets to match.");
  const matchPaperPath = resolveStoredPath(assessment.paper_file);
  if (!matchPaperPath) {
    throw new Error("match-targets: upload the exam paper first so questions can be matched.");
  }
  const questionNumbers = listQuestions(assessmentId).map((q) => q.number);
  if (questionNumbers.length === 0) throw new Error("match-targets: no questions yet.");

  const pages = await extractFileText(matchPaperPath);
  const paperText = pages.join("\n\n").slice(0, 12000);
  const targetList = cleanTargets.map((t, i) => `${i + 1}. ${t}`).join("\n");
  const questionList = questionNumbers.map((n) => `- Question ${n}`).join("\n");

  const prompt = `You are matching each question of an IB DP mathematics exam to the learning target it
primarily assesses. Here are the teacher's learning targets:
${targetList}

Here is the exam paper text:
--- PAPER START ---
${paperText}
--- PAPER END ---

THE QUESTIONS TO MAP:
${questionList}

For each question, choose the ONE target from the list above that it primarily assesses (the target
text must be copied EXACTLY from the list). Skip a question only if you genuinely cannot tell — omit
it rather than guess.

Return ONLY strict JSON, no prose, no code fences:
{ "mapping": [ { "questionNumber": "<string>", "target": "<exact target text>" }, ... ] }`;

  const parsed = await runClaudeJson<{ mapping?: unknown }>({
    purpose: "dp-match-targets",
    prompt,
    forbiddenNames: getForbiddenNames(),
  });
  const targetSet = new Set(cleanTargets);
  return Array.isArray(parsed.mapping)
    ? (parsed.mapping as { questionNumber?: unknown; target?: unknown }[])
        .map((m) => ({
          questionNumber: String(m.questionNumber ?? "").trim(),
          target: String(m.target ?? "").trim(),
        }))
        .filter((m) => m.questionNumber && targetSet.has(m.target))
    : [];
}

/**
 * Extracts learning targets from the DP paper's cover page(s) and proposes a question -> target
 * mapping (spec P5). Does not persist anything — the caller (setup action) decides how to store
 * the result and the teacher confirms/edits it in the UI.
 */
export async function extractCoverTargets(assessmentId: number): Promise<CoverTargetsResult> {
  const assessment = getAssessment(assessmentId);
  if (!assessment) throw new Error(`cover-targets: assessment ${assessmentId} not found`);
  if (!assessment.paper_file) {
    throw new Error(`cover-targets: assessment ${assessmentId} has no paper file uploaded`);
  }
  const paperPath = resolveStoredPath(assessment.paper_file);
  if (!paperPath) {
    throw new Error(
      `cover-targets: the uploaded paper is missing from data/ (recorded as "${displayStoredPath(
        assessment.paper_file
      )}"). Upload it again in setup.`
    );
  }

  const pages = await extractFileText(paperPath);
  const coverText = pages.slice(0, MAX_COVER_PAGES).join("\n\n").slice(0, MAX_COVER_CHARS);
  const questionNumbers = listQuestions(assessmentId).map((q) => q.number);

  const forbiddenNames = getForbiddenNames();
  const prompt = buildPrompt(coverText, questionNumbers);
  const parsed = await runClaudeJson<{
    targets?: unknown;
    mapping?: unknown;
  }>({ purpose: "dp-cover-targets", prompt, forbiddenNames });

  const targets = Array.isArray(parsed.targets)
    ? parsed.targets.map((t) => String(t).trim()).filter(Boolean)
    : [];
  const targetSet = new Set(targets);
  const mapping = Array.isArray(parsed.mapping)
    ? (parsed.mapping as { questionNumber?: unknown; target?: unknown }[])
        .map((m) => ({ questionNumber: String(m.questionNumber ?? "").trim(), target: String(m.target ?? "").trim() }))
        .filter((m) => m.questionNumber && targetSet.has(m.target))
    : [];

  return { targets, mapping };
}

export type SuggestedTarget = { questionNumber: string; code: string | null; newTarget: string | null };

/**
 * For a paper with no learning targets on its cover: reads each question and picks the
 * target from the teacher's own library that it primarily assesses. Where nothing in the
 * library fits, it proposes a new wording in the library's style, which the caller files
 * as a proposed target for the teacher to approve or merge. Nothing is stored here.
 */
export async function suggestTargetsFromQuestions(
  assessmentId: number,
  library: { code: string; name: string; unit: string | null }[]
): Promise<SuggestedTarget[]> {
  const assessment = getAssessment(assessmentId);
  if (!assessment) throw new Error(`suggest-targets: assessment ${assessmentId} not found`);
  const paperPath = resolveStoredPath(assessment.paper_file);
  if (!paperPath) throw new Error("Upload the exam paper first, so the questions can be read.");
  const questionNumbers = listQuestions(assessmentId).map((q) => q.number);
  if (questionNumbers.length === 0) throw new Error("There are no questions yet: read the markscheme first.");

  const paperText = (await extractFileText(paperPath)).join("\n\n").slice(0, 30000);
  const byUnit = new Map<string, string[]>();
  for (const t of library) byUnit.set(t.unit ?? "Other", [...(byUnit.get(t.unit ?? "Other") ?? []), `  ${t.code}  ${t.name}`]);
  const libraryBlock =
    library.length > 0
      ? [...byUnit.entries()].map(([unit, lines]) => `${unit}:\n${lines.join("\n")}`).join("\n")
      : "(the teacher's list is empty for this grade)";

  const prompt = `A teacher's test has no learning targets printed on it. Read each question below and say
which learning target it primarily assesses.

THE TEACHER'S OWN LIST OF LEARNING TARGETS (code, then wording):
${libraryBlock}

THE TEST PAPER:
--- PAPER START ---
${paperText}
--- PAPER END ---

THE QUESTIONS TO MAP:
${questionNumbers.map((n) => `- Question ${n}`).join("\n")}

For each question:
- If a target on the teacher's list is what the question mainly assesses, give its code exactly as
  listed. Prefer the list: a close fit on the list beats a new wording.
- Only if nothing on the list fits, write ONE new target for the skill the question mainly
  assesses, in the same style as the list (a short "I can ..." statement naming one skill; no
  question numbers, no context from the question such as names or objects).
- Give one target per question, never both a code and a new wording.

Return ONLY strict JSON, no prose, no code fences:
{ "mapping": [ { "questionNumber": "<string>", "code": "<code from the list or null>", "newTarget": "<new wording or null>" }, ... ] }`;

  const parsed = await runClaudeJson<{ mapping?: unknown }>({
    purpose: "suggest-targets",
    prompt,
    forbiddenNames: getForbiddenNames(),
  });
  const codes = new Set(library.map((t) => t.code));
  const rows = Array.isArray(parsed.mapping) ? (parsed.mapping as Record<string, unknown>[]) : [];
  return rows
    .map((m) => {
      const code = typeof m.code === "string" && codes.has(m.code.trim()) ? m.code.trim() : null;
      const newTarget = !code && typeof m.newTarget === "string" && m.newTarget.trim() ? m.newTarget.trim().slice(0, 240) : null;
      return { questionNumber: String(m.questionNumber ?? "").trim(), code, newTarget };
    })
    .filter((m) => m.questionNumber && (m.code || m.newTarget));
}
