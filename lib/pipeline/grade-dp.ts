import "server-only";

import fs from "node:fs";
import path from "node:path";

import { dpRulesFor, dpSubjectTitle } from "@/lib/profiles/dp-rules";
import {
  getApplicableMarkingInstructions,
  getAssessment,
  getClass,
  getStudent,
  getSubmission,
  listQuestions,
  listTranscripts,
  unapproveReportIfApproved,
  updateSubmission,
  upsertGrading,
} from "@/lib/db/queries";
import type {
  AssessmentRow,
  DpGradingQuestion,
  DpGradingSubpart,
  DpMarkAward,
  DpQuestionScheme,
  DpSchemeMark,
  DpSubpart,
  GradingQuestion,
  QuestionRow,
  TranscriptQuestion,
} from "@/lib/types";
import { getForbiddenNames, scrubOutput } from "@/lib/pipeline/guards";
import { runClaudeJson } from "@/lib/pipeline/run";
import { getDpGrading, recomputeAndPersistDpResult } from "@/lib/submissions/dp-grading";
import { pickFinal, sumQuestionMarks } from "@/lib/submissions/dp-calc";
import type { RunClaudeOptions } from "@/lib/ai/claude";

// ---------------------------------------------------------------------------
// Precondition error — mirrors lib/pipeline/grade.ts exactly (same shape/name)
// so the route can 409 with the same `unresolvedFlags` payload the MYP route
// uses. Behaviour is identical: an illegible flag with resolvedText===undefined
// still needs the teacher; resolvedText==="" means "ungradeable, no credit".
// ---------------------------------------------------------------------------

/** Thrown when the precondition fails: illegible flags still awaiting the teacher. */
export class UnresolvedFlagsError extends Error {
  flags: { questionNumber: string; stepIndex: number; note: string }[];
  constructor(flags: { questionNumber: string; stepIndex: number; note: string }[]) {
    super(`grade-dp: ${flags.length} illegible flag(s) still unresolved`);
    this.name = "UnresolvedFlagsError";
    this.flags = flags;
  }
}

// ---------------------------------------------------------------------------
// Default IB marking rules (spec P8 summary). Always included; the per-paper
// "Instructions to Examiners" (data/dp/<assessmentId>/examiner-instructions.txt)
// are appended on top when present.
// ---------------------------------------------------------------------------

export { DEFAULT_DP_RULES } from "@/lib/profiles/dp-rules";

// ---------------------------------------------------------------------------
// Injectable JSON runner — defaults to the real CLI-backed runClaudeJson, but
// scripts/dp-synthetic-check.ts injects its own DB-free CLI runner so the
// synthetic harness never touches data/app.db.
// ---------------------------------------------------------------------------

export type DpJsonRunner = <T>(opts: RunClaudeOptions) => Promise<T>;

// ---------------------------------------------------------------------------
// Rendering helpers
// ---------------------------------------------------------------------------

/**
 * Renders one question's transcript for the grader, folding in the teacher's
 * illegible-flag resolutions (identical semantics to lib/pipeline/grade.ts):
 *   - resolvedText non-empty -> use the corrected text.
 *   - resolvedText === ""     -> ungradeable segment, earns NO credit.
 */
function renderResolvedTranscript(tq: TranscriptQuestion): string {
  if (tq.blank || tq.steps.length === 0) {
    return "(BLANK — the student showed no work for this question.)";
  }
  const flagByStep = new Map<number, { note: string; resolvedText?: string }>();
  for (const f of tq.illegible) flagByStep.set(f.stepIndex, f);

  // Lines the teacher has taken out of the answer are dropped here, and the
  // rest renumbered, so the model never sees working she has already said does
  // not count — and never sees a gap where it was.
  return tq.steps
    .map((step, idx) => ({ step, idx }))
    .filter(({ step }) => !step.omitted)
    .map(({ step, idx }, position) => {
      const n = position + 1;
      const flag = flagByStep.get(idx);
      if (flag) {
        if (flag.resolvedText && flag.resolvedText.trim() !== "") {
          return `  ${n}. ${flag.resolvedText}   [teacher-corrected illegible segment]`;
        }
        if (flag.resolvedText === "") {
          return `  ${n}. ${step.text}   [UNGRADEABLE illegible segment — earns no credit: ${flag.note}]`;
        }
        if (step.text.includes("[?]")) {
          // Marking no longer waits for a part nobody could read (the teacher's
          // decision of 10 Dec): it is marked on what is there and stays flagged.
          return `  ${n}. ${step.text}   [PART UNREAD — "[?]" marks what could not be read on the page: ${flag.note}. Do NOT guess what it says. Credit only what the readable part shows. If what is unread could change the mark for this question, say so in the evidence in a sentence starting "UNREAD:"]`;
        }
        // Still open on a line read in full: graded as written, with the reader's doubt beside it.
        return `  ${n}. ${step.text}   [low confidence — the reader noted: ${flag.note}]`;
      }
      const conf = step.confident ? "" : "   [low confidence]";
      return `  ${n}. ${step.text}${conf}`;
    })
    .join("\n");
}

/** Renders the verbatim markscheme for a question so the grader marks against the official notation. */
function renderScheme(scheme: DpQuestionScheme): string {
  const parts = scheme.subparts.map((sp) => renderSubpart(sp));
  return `MARK SCHEME (total ${scheme.totalMarks} marks):\n${parts.join("\n\n")}`;
}

function renderSubpart(sp: DpSubpart): string {
  const header = sp.label ? `Part (${sp.label})` : "Question";
  const marks = sp.marks
    .map((m) => {
      const bits = [
        `id="${m.id}"`,
        `code=${m.code}`,
        `worth ${m.value}`,
        m.implied ? "IMPLIED" : null,
        m.ft ? "ft" : null,
        m.alt ? `altGroup=${m.alt}` : null,
      ]
        .filter(Boolean)
        .join(", ");
      return `    - [${bits}] ${m.descriptor}`;
    })
    .join("\n");
  const notes =
    sp.notes.length > 0
      ? `\n  BINDING NOTES (override the general rules for this part):\n${sp.notes
          .map((n) => `    * ${n}`)
          .join("\n")}`
      : "";
  return `${header} [${sp.maxMarks} marks]
  Scheme text: ${sp.scheme}
  Marks to award:
${marks}${notes}`;
}

// ---------------------------------------------------------------------------
// Model I/O contracts
// ---------------------------------------------------------------------------

type Pass1Award = { markId: string; awarded: boolean; evidence: string };
type Pass1Subpart = { label: string; awards: Pass1Award[]; flags?: string[] };
type Pass2Award = { markId: string; conservativeAwarded: boolean; argument?: string };
type Pass2Subpart = { label: string; awards: Pass2Award[] };

// ---------------------------------------------------------------------------
// Pure per-question judging — testable via scripts/dp-synthetic-check.ts
// ---------------------------------------------------------------------------

export type GradeDpQuestionOptions = {
  /** "Mathematics" (the default, as the prompts always said) or the class's subject. */
  subjectTitle?: string;
  questionNumber?: string;
  pseudonym?: string;
  forbiddenNames?: string[];
  runJson?: DpJsonRunner;
};

/**
 * Judges ONE question's transcript against its DpQuestionScheme under `rules`,
 * running two CLI passes (evidence-anchored pass 1, then a skeptical
 * conservative pass 2 that may only DOWNGRADE). Returns a DpGradingQuestion.
 *
 * Pure with respect to the database — it never reads or writes app.db; all data
 * arrives as arguments and the model runner is injectable. A BLANK transcript is
 * short-circuited to zero credit without a CLI call.
 */
export async function gradeDpQuestion(
  transcript: TranscriptQuestion,
  scheme: DpQuestionScheme,
  rules: string,
  options: GradeDpQuestionOptions = {}
): Promise<DpGradingQuestion> {
  const {
    subjectTitle = "Mathematics",
    questionNumber = transcript.questionNumber || "?",
    pseudonym = "the student",
    forbiddenNames = [],
    runJson = runClaudeJson as DpJsonRunner,
  } = options;

  // BLANK -> no credit, no CLI call (spec: blank = no marks).
  if (transcript.blank || transcript.steps.length === 0) {
    const subparts: DpGradingSubpart[] = scheme.subparts.map((sp) => ({
      label: sp.label,
      awards: sp.marks.map((m) => zeroAward(m, "BLANK — the student showed no work for this question.")),
      flags: [],
    }));
    return { subparts, totalAwarded: 0 };
  }

  const transcriptText = renderResolvedTranscript(transcript);
  const schemeText = renderScheme(scheme);

  // ---- PASS 1 — evidence-anchored marking ----
  const pass1 = await runJson<Pass1Subpart[]>({
    purpose: "grade-dp-pass1",
    forbiddenNames,
    prompt: buildPass1Prompt({ subjectTitle, questionNumber, pseudonym, transcriptText, schemeText, rules }),
  });
  const pass1ByLabel = indexSubparts(pass1);

  // ---- PASS 2 — skeptical second marker, may only LOWER ----
  // With no mark awarded there is nothing it could lower, so it is not asked: the
  // result is the same as if it had been (89 of 598 second passes in three weeks
  // of December 2026 were of this kind).
  const anyAwarded = (Array.isArray(pass1) ? pass1 : []).some((sp) => (sp?.awards ?? []).some((a) => Boolean(a?.awarded)));
  const pass2 = !anyAwarded ? [] : await runJson<Pass2Subpart[]>({
    purpose: "grade-dp-pass2",
    forbiddenNames,
    prompt: buildPass2Prompt({
      subjectTitle,
      questionNumber,
      pseudonym,
      transcriptText,
      schemeText,
      rules,
      pass1,
    }),
  });
  const pass2ByLabel = indexSubparts(pass2);

  // ---- Merge into DpGradingQuestion ----
  const subparts: DpGradingSubpart[] = [];
  let totalAwarded = 0;

  for (const sp of scheme.subparts) {
    const p1 = pass1ByLabel.get(sp.label);
    const p2 = pass2ByLabel.get(sp.label);
    const p1AwardById = new Map((p1?.awards ?? []).map((a) => [a.markId, a] as const));
    const p2AwardById = new Map((p2?.awards ?? []).map((a) => [a.markId, a] as const));

    let spAwarded = 0;
    const awards: DpMarkAward[] = sp.marks.map((m) => {
      const a1 = p1AwardById.get(m.id);
      const awarded = Boolean(a1?.awarded);
      const rawEvidence = a1?.evidence ?? "No judgment returned for this mark.";
      const evidence = scrubOutput(rawEvidence, forbiddenNames).text;

      // Conservative pass can only DOWNGRADE. If pass 1 already said false it
      // stays false; if pass 2 is missing, mirror pass 1.
      const a2 = p2AwardById.get(m.id);
      const conservativeAwarded = awarded && a2 ? a2.conservativeAwarded !== false : awarded;
      const lowered = awarded && !conservativeAwarded;
      const note =
        lowered && a2?.argument ? scrubOutput(a2.argument, forbiddenNames).text || undefined : undefined;

      if (awarded) spAwarded += m.value;
      return {
        markId: m.id,
        code: m.code,
        awarded,
        conservativeAwarded,
        evidence,
        ...(note ? { note } : {}),
      };
    });
    // Never award a sub-part more than its stated max — a correct-answer mark (C1/C2/C3)
    // is an ALTERNATIVE to that sub-part's method/accuracy marks, not an addition, so a
    // scheme carrying both must still cap at maxMarks.
    totalAwarded += Math.min(spAwarded, sp.maxMarks);

    const flags = [...(p1?.flags ?? [])]
      .filter((f) => typeof f === "string" && f.trim() !== "")
      .map((f) => scrubOutput(f, forbiddenNames).text);
    // A mark the model never judged is itself an ambiguity worth surfacing.
    for (const m of sp.marks) {
      if (!p1AwardById.has(m.id)) {
        flags.push(`No judgment returned for mark ${m.id} (${m.code}) — review manually.`);
      }
    }

    subparts.push({ label: sp.label, awards, flags });
  }

  return { subparts, totalAwarded };
}

function zeroAward(m: DpSchemeMark, evidence: string): DpMarkAward {
  return {
    markId: m.id,
    code: m.code,
    awarded: false,
    conservativeAwarded: false,
    evidence,
  };
}

function indexSubparts<T extends { label: string }>(subs: T[]): Map<string, T> {
  const map = new Map<string, T>();
  if (Array.isArray(subs)) {
    for (const s of subs) {
      if (s && typeof s.label === "string") map.set(s.label.trim(), s);
    }
  }
  return map;
}

// ---------------------------------------------------------------------------
// Prompt builders
// ---------------------------------------------------------------------------

function buildPass1Prompt(args: {
  subjectTitle: string;
  questionNumber: string;
  pseudonym: string;
  transcriptText: string;
  schemeText: string;
  rules: string;
}): string {
  const { subjectTitle, questionNumber, pseudonym, transcriptText, schemeText, rules } = args;
  return `You are an IB DP ${subjectTitle} examiner marking question ${questionNumber} for student ${pseudonym}.
Mark STRICTLY, mark by mark, against the official mark scheme below, applying the marking rules literally.
You are marking blind: judge ONLY the transcribed student work; do not solve the problem yourself and do not
assume marks for a correct-looking answer without inspecting the working.

${rules}

${schemeText}

STUDENT WORK (transcribed; steps are numbered; "[scratch]" / crossed-out steps earn nothing;
"[UNGRADEABLE illegible segment]" earns nothing for that segment):
${transcriptText}

For EVERY mark listed in the scheme decide award true/false and cite the exact student step number that
justifies it (or state why it is denied). Binding Notes override the general rules. Multiple A marks on one
line are independent. Never award an A after M0 on the same method unless a Note allows it. If an ambiguity
is unresolved by the rules and Notes, set award=false and add a "flags" entry explaining it — never guess.

Return ONLY strict JSON: an array with one object per sub-part, each exactly:
{ "label": "<the sub-part label exactly as given, e.g. \\"a\\" or \\"b.i\\" or \\"\\" if none>",
  "awards": [ { "markId": "<the scheme mark id>", "awarded": <true|false>, "evidence": "<cite the step number>" } ],
  "flags": [ "<ambiguity needing the teacher's decision>" ] }
No prose, no code fences.`;
}

function buildPass2Prompt(args: {
  questionNumber: string;
  pseudonym: string;
  transcriptText: string;
  schemeText: string;
  rules: string;
  pass1: Pass1Subpart[];
  subjectTitle: string;
}): string {
  const { subjectTitle, questionNumber, pseudonym, transcriptText, schemeText, rules, pass1 } = args;
  const mathematics = subjectTitle === "Mathematics";
  return `You are a SKEPTICAL SECOND EXAMINER re-checking a first examiner's marking of IB DP ${subjectTitle}
question ${questionNumber} for student ${pseudonym}. Your ONLY job is to find marks the first examiner awarded
too generously and set them to false. You may NEVER raise a mark: if a mark was false it stays false; if the
evidence fully supports an awarded mark, keep conservativeAwarded=true and leave argument empty.

${
  mathematics
    ? `Be suspicious of: A marks awarded after an M0 on the same method, marks awarded without visible justification,
answer marks for values below 3 s.f. / wrongly rounded / in calculator notation, credit for crossed-out or
illegible work, and follow-through applied where the rules forbid it.`
    : `Be suspicious of: marks awarded without visible justification, a vaguer or partly wrong statement credited as
if it said the same thing, marks the scheme ties to a unit or precision the answer does not have, credit for
crossed-out or illegible work, and error carried forward where the rules forbid it.`
} Cite the student step in your argument
whenever you lower a mark.

${rules}

${schemeText}

STUDENT WORK (transcribed):
${transcriptText}

FIRST-PASS MARKING TO SCRUTINISE:
${JSON.stringify(pass1, null, 2)}

Return ONLY strict JSON: an array with one object per sub-part, each exactly:
{ "label": "<sub-part label exactly as given>",
  "awards": [ { "markId": "<scheme mark id>", "conservativeAwarded": <true|false>, "argument": "<why you lowered it, citing the step; empty string if unchanged>" } ] }
No prose, no code fences.`;
}

// ---------------------------------------------------------------------------
// Per-submission pipeline
// ---------------------------------------------------------------------------

export type GradeDpResult = {
  submissionId: number;
  gradedQuestions: number;
  totalMarks: number;
  conservativeMarks: number;
  maxMarks: number;
  pct: number;
  grade: number;
};

/** Reads the per-paper examiner instructions if the teacher supplied them. */
function loadExaminerInstructions(assessmentId: number): string | null {
  const file = path.join(process.cwd(), "data", "dp", String(assessmentId), "examiner-instructions.txt");
  try {
    if (fs.existsSync(file)) {
      const text = fs.readFileSync(file, "utf-8").trim();
      return text.length > 0 ? text : null;
    }
  } catch {
    /* fall through to null — the default rules still apply */
  }
  return null;
}

/** The rules every DP question is marked by: the class's, the paper's examiner notes, her own notes. */
function dpMarkingRules(assessment: AssessmentRow): { rules: string; subjectTitle: string } {
  const examiner = loadExaminerInstructions(assessment.id);
  const markingNotes = getApplicableMarkingInstructions(assessment.id)
    .map((m) => `- ${m.text}`)
    .join("\n");
  // The class's rules: her own text, else the subject's starting text (for
  // mathematics, the summary the app always used, word for word).
  const cls = assessment.class_id !== null ? getClass(assessment.class_id) : undefined;
  const subjectTitle = dpSubjectTitle(cls?.subject);
  const rules = [
    dpRulesFor(cls),
    examiner ? `PAPER-SPECIFIC INSTRUCTIONS TO EXAMINERS (these take precedence):\n${examiner}` : null,
    markingNotes
      ? `TEACHER'S MARKING NOTES (apply these; they override the defaults where they conflict):\n${markingNotes}`
      : null,
  ]
    .filter(Boolean)
    .join("\n\n");

  return { rules, subjectTitle };
}

/** Grades one DP submission mark-by-mark and persists gradings + dp_result. */
export async function gradeDpSubmission(submissionId: number): Promise<GradeDpResult> {
  const submission = getSubmission(submissionId);
  if (!submission) throw new Error(`grade-dp: submission ${submissionId} not found`);
  if (submission.status === "absent") throw new Error(`grade-dp: submission ${submissionId} is absent`);
  if (submission.student_id == null) {
    throw new Error(`grade-dp: submission ${submissionId} has no student assigned`);
  }
  const student = getStudent(submission.student_id);
  if (!student) throw new Error(`grade-dp: student ${submission.student_id} not found`);

  const assessment = getAssessment(submission.assessment_id);
  if (!assessment) throw new Error(`grade-dp: assessment ${submission.assessment_id} not found`);
  if (assessment.programme !== "DP") {
    throw new Error(`grade-dp: assessment ${assessment.id} is not a DP assessment`);
  }

  const questions = listQuestions(assessment.id);
  const questionById = new Map(questions.map((q) => [q.id, q] as const));
  const transcripts = listTranscripts(submission.id);
  if (transcripts.length === 0) {
    throw new Error(`grade-dp: submission ${submissionId} has no transcripts — transcribe first`);
  }

  // Open unreadable parts no longer stop marking (her decision, 10 Dec 2026): they
  // are often beside the point of the mark. The grader is told exactly which lines
  // have a part unread (renderResolvedTranscript), and the question stays flagged
  // on the review page until she settles the line.

  const forbiddenNames = getForbiddenNames(student.class_id);
  const { rules, subjectTitle } = dpMarkingRules(assessment);

  const items = transcripts
    .map((t) => ({ q: questionById.get(t.question_id), tq: t.content }))
    .filter((x): x is { q: QuestionRow; tq: TranscriptQuestion } => x.q !== undefined)
    .sort((a, b) => a.q.id - b.q.id);

  let totalMarks = 0;
  let conservativeMarks = 0;
  let maxMarks = 0;
  let graded = 0;

  // Questions are marked in parallel (each is independent: pass1+pass2 against its
  // own mark scheme). This only changes WHEN calls run, never WHAT they do, so grades
  // are identical to sequential marking — just ~4x faster on the wall clock.
  const gradable = items.filter((it) => it.q.dp_scheme);
  // The one AI queue (lib/ai/queue.ts) decides how many really run at once.
  const QUESTION_CONCURRENCY = 6;
  const pseudonym = student.pseudonym;
  let cursor = 0;
  async function worker() {
    while (true) {
      const item = gradable[cursor++];
      if (!item) return;
      const { q, tq } = item;
      const scheme = q.dp_scheme!;
      const grading = await gradeDpQuestion(tq, scheme, rules, {
        subjectTitle,
        questionNumber: q.number,
        pseudonym,
        forbiddenNames,
        runJson: runClaudeJson as DpJsonRunner,
      });
      // These run synchronously between awaits (JS is single-threaded), so the
      // accumulators and the SQLite writes never actually overlap.
      upsertGrading({
        submission_id: submissionId,
        question_id: q.id,
        content: grading as unknown as GradingQuestion,
      });
      totalMarks += grading.totalAwarded;
      conservativeMarks += conservativeTotal(grading, scheme);
      maxMarks += scheme.totalMarks;
      graded++;
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(QUESTION_CONCURRENCY, gradable.length) }, () => worker())
  );

  // The stored result is computed from the decided marks — the conservative
  // pass until the teacher changes one — exactly as the review screen
  // recomputes it, so the gradebook and the ticked marks agree from the start.
  const { pct, grade } = recomputeAndPersistDpResult(assessment.id, submission.id);

  updateSubmission(submission.id, { status: "graded" });

  return {
    submissionId: submission.id,
    gradedQuestions: graded,
    totalMarks,
    conservativeMarks,
    maxMarks,
    pct,
    grade,
  };
}

export type GradeDpQuestionResult = {
  submissionId: number;
  questionId: number;
  questionNumber: string;
  before: number | null;
  after: number;
  pct: number;
  grade: number;
};

/**
 * Marks ONE question of a DP paper again, after the teacher has fixed what was
 * read for it. The question's marks are replaced (marks she ticked by hand on it
 * included, since the point is to mark the corrected reading); every other
 * question keeps its marks. The paper's total, percentage and grade are worked out
 * again, and an approved report goes back to draft if the marks moved.
 */
export async function gradeOneDpQuestion(submissionId: number, questionId: number): Promise<GradeDpQuestionResult> {
  const submission = getSubmission(submissionId);
  if (!submission) throw new Error(`grade-dp: submission ${submissionId} not found`);
  if (submission.status === "absent") throw new Error(`grade-dp: submission ${submissionId} is absent`);
  if (submission.student_id == null) throw new Error(`grade-dp: submission ${submissionId} has no student assigned`);
  const student = getStudent(submission.student_id);
  if (!student) throw new Error(`grade-dp: student ${submission.student_id} not found`);
  const assessment = getAssessment(submission.assessment_id);
  if (!assessment || assessment.programme !== "DP") {
    throw new Error(`grade-dp: submission ${submissionId} is not on a DP assessment`);
  }
  const q = listQuestions(assessment.id).find((x) => x.id === questionId);
  if (!q) throw new Error("This question is not on this paper's assessment.");
  if (!q.dp_scheme) throw new Error(`Question ${q.number} has no mark scheme yet, so it cannot be marked.`);
  const tq = listTranscripts(submission.id).find((t) => t.question_id === questionId)?.content;
  if (!tq) throw new Error("This question has nothing read for it on this paper yet, so there is nothing to mark.");

  const { rules, subjectTitle } = dpMarkingRules(assessment);
  const previous = getDpGrading(submission.id, q.id)?.content;
  const before = previous ? sumQuestionMarks(previous, q.dp_scheme, pickFinal) : null;

  const grading = await gradeDpQuestion(tq, q.dp_scheme, rules, {
    subjectTitle,
    questionNumber: q.number,
    pseudonym: student.pseudonym,
    forbiddenNames: getForbiddenNames(student.class_id),
    runJson: runClaudeJson as DpJsonRunner,
  });
  upsertGrading({ submission_id: submission.id, question_id: q.id, content: grading as unknown as GradingQuestion });
  const after = sumQuestionMarks(grading, q.dp_scheme, pickFinal);

  const { pct, grade } = recomputeAndPersistDpResult(assessment.id, submission.id);
  const reportReopened = before !== after && unapproveReportIfApproved(submission.id);
  if (reportReopened || ["uploaded", "assigned", "transcribed"].includes(submission.status)) {
    updateSubmission(submission.id, { status: "graded" });
  }
  return { submissionId: submission.id, questionId: q.id, questionNumber: q.number, before, after, pct, grade };
}

/** Sum of mark values whose conservative (skeptical) judgment kept them awarded. */
function conservativeTotal(grading: DpGradingQuestion, scheme: DpQuestionScheme): number {
  const maxByLabel = new Map((scheme.subparts ?? []).map((sp) => [sp.label, sp.maxMarks]));
  let sum = 0;
  for (const sp of grading.subparts) {
    let spSum = 0;
    for (const a of sp.awards) {
      if (a.conservativeAwarded) spSum += markValue(a);
    }
    const cap = maxByLabel.get(sp.label);
    sum += cap != null ? Math.min(spSum, cap) : spSum;
  }
  return sum;
}

/** A2/A3 carry >1 mark; recover the value from the code when we only hold the award. */
function markValue(a: DpMarkAward): number {
  const m = a.code.match(/(\d+)/);
  return m ? Number(m[1]) : 1;
}
