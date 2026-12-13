import "server-only";

import fs from "node:fs";
import path from "node:path";
import { runClaudeJson } from "@/lib/pipeline/run";
import { getForbiddenNames, scrubOutput } from "@/lib/pipeline/guards";
import {
  getIaChecklist,
  getIaCriterionNotes,
  getIaExploration,
  getLatestIaDocument,
  getLatestIaOutput,
  getStudent,
  insertIaOutput,
} from "@/lib/db/queries";
import { mathCheckPromptBlock, runMathCheck } from "@/lib/ia/math-check";
import { buildFollowUpPrompt, draftPoints, followUpPromptBlock, readFollowUp } from "@/lib/ia/final-followup";
import { iaNotesPromptBlock } from "@/lib/ia/criterion-notes";
import { needsTopic, saveExtractedTopic, TOPIC_INSTRUCTION } from "@/lib/ia/topic";
import { IA_CRITERIA } from "@/lib/types";
import type { IaAuthenticity, IaCriterionMark, IaDraftFeedback, IaFinalMarks, IaFollowUp, IaMathCheck, IaOutputRow } from "@/lib/types";
import { requireIaScheme, type IaSchemeInfo } from "@/lib/ia/scheme";

const RUBRIC_PATH = path.join(process.cwd(), "specs", "reference", "exploration-rubric-sl-v1.4.txt");
const CALIBRATION_PATH = path.join(process.cwd(), "specs", "reference", "ia-calibration-notes.md");

function loadRubric(): string {
  return fs.readFileSync(RUBRIC_PATH, "utf-8");
}

function loadCalibration(): string {
  try {
    return fs.readFileSync(CALIBRATION_PATH, "utf-8");
  } catch {
    return "";
  }
}

/** Thrown when no final document has been uploaded yet — the precondition for this call. */
export class MissingFinalError extends Error {}

const MAX_BY_CRITERION: Record<string, number> = Object.fromEntries(
  IA_CRITERIA.map((c) => [c.key, c.max])
);

function criteriaSummary(): string {
  return IA_CRITERIA.map((c) => `${c.key} (${c.name}) — max ${c.max}`).join("; ");
}

function checklistBlock(checklist: string): string {
  const trimmed = checklist.trim();
  if (!trimmed) return "";
  return `\nTEACHER'S PERSONAL CHECKLIST (apply this in addition to the rubric; where it is more
specific than the rubric, follow it):\n${trimmed}\n`;
}

function buildPrompt(
  pseudonym: string,
  finalText: string,
  rubric: string,
  checklist: string,
  calibration: string,
  guideNotes: string,
  needTopic: boolean,
  /** The math recheck and the follow-up on the draft feedback, as prompt text; empty when there is neither. */
  findings = ""
): string {
  return `You are marking the FINAL submission of an IB Diploma Mathematics: Applications and
Interpretation SL Internal Assessment (Mathematical Exploration). Author pseudonym: ${pseudonym}.
Refer to the author ONLY as {{NAME}} — never write any other name.

Assess against these criteria (official maxima): ${criteriaSummary()}. Total is out of 20.

TEACHER'S ANNOTATED RUBRIC (primary reference — use ITS descriptors, not a generic IB rubric):
${rubric}
${guideNotes}${checklistBlock(checklist)}${calibration ? `\nTEACHER'S CALIBRATED STANDARDS (apply these together with the rubric):\n${calibration}\n` : ""}
MARKING RULE — generous within the rubric (teacher's standing rule for FINAL marking): actively look
for the evidence that JUSTIFIES the higher of two adjacent bands, and award it whenever the rubric's
descriptor for that band is genuinely met. Resolve honest ambiguity UPWARD, not downward. This is not
licence to invent: every mark must still be supported by evidence you can quote, and you must never
exceed what the rubric describes — but do not withhold a band the work has earned. Remember most
authors are not native English speakers; never lower a criterion for language (see the calibration
notes).
${findings}
${MODERATOR_RULES}

FINAL EXPLORATION TEXT (pseudonymized):
${finalText}

For EACH criterion A-E, propose an integer mark (within the official maximum) with:
- evidence: an array of { "quote": "<short quote from the exploration, copied exactly>", "location":
  "<page or section, e.g. 'p. 4' or 'Section 2'>", "why": "<what this passage shows for the criterion>" }
  — at least one item, quoting the actual text
- justification: why this mark and not the one above it, argued against the rubric's level descriptors
  and the teacher's checklist

Also write:
- toddleComment: a warm, student-facing paragraph (3-5 sentences), addressed to {{NAME}}, the teacher
  can paste into Toddle. Recognise what was done well and name 1-2 things to build on. No criterion
  letters, no marks, no jargon.
- authenticity: a teacher-only integrity check. This is NOT an accusation and NOT a
  plagiarism/AI-detection verdict — you cannot and must not claim to detect either. Only note INTERNAL
  inconsistencies worth a second look: abrupt shifts in voice or register, or passages markedly more
  sophisticated than the surrounding work. Set level to "look" only if you genuinely see such a shift,
  otherwise "ok". In notes, describe what to look at and where, in neutral language ("the tone in
  Section 3 differs from the rest — worth confirming with {{NAME}}"). If level is "ok", notes may be [].

${needTopic ? TOPIC_INSTRUCTION : ""}Return ONLY strict JSON matching exactly this shape (all five criteria, in order):
{
  "criteria": [
    { "criterion": "A", "proposed": <0-4>, "evidence": [{ "quote": "...", "location": "...", "why": "..." }], "justification": "..." },
    { "criterion": "B", "proposed": <0-4>, "evidence": [{ "quote": "...", "location": "...", "why": "..." }], "justification": "..." },
    { "criterion": "C", "proposed": <0-3>, "evidence": [{ "quote": "...", "location": "...", "why": "..." }], "justification": "..." },
    { "criterion": "D", "proposed": <0-3>, "evidence": [{ "quote": "...", "location": "...", "why": "..." }], "justification": "..." },
    { "criterion": "E", "proposed": <0-6>, "evidence": [{ "quote": "...", "location": "...", "why": "..." }], "justification": "..." }
  ],
  "total": <0-20>,
  "toddleComment": "<string>",
  "authenticity": { "level": "ok" | "look", "notes": ["..."] }
}
No prose, no code fences.`;
}

/**
 * The same marking for another Diploma subject's IA: its criteria, maxima and
 * rubric from the subject guide, without the maths exploration's own notes.
 */
function buildSchemePrompt(pseudonym: string, finalText: string, scheme: IaSchemeInfo, needTopic: boolean, findings = ""): string {
  const summary = scheme.criteria.map((c) => `${c.key} (${c.name}) — max ${c.max}`).join("; ");
  const shape = scheme.criteria
    .map((c) => `    { "criterion": "${c.key}", "proposed": <0-${c.max}>, "evidence": [{ "quote": "...", "location": "...", "why": "..." }], "justification": "..." }`)
    .join(",\n");
  const keys = scheme.criteria.map((c) => c.key);
  return `You are marking the FINAL submission of an IB Diploma ${scheme.subjectLabel} Internal Assessment
(${scheme.name}). Author pseudonym: ${pseudonym}.
Refer to the author ONLY as {{NAME}} — never write any other name.

Assess against these criteria (official maxima): ${summary}. Total is out of ${scheme.total}.

RUBRIC FROM THE SUBJECT GUIDE (primary reference — use ITS descriptors):
${scheme.rubric ?? ""}

MARKING RULE — generous within the rubric (teacher's standing rule for FINAL marking): actively look
for the evidence that JUSTIFIES the higher of two adjacent bands, and award it whenever the rubric's
descriptor for that band is genuinely met. Resolve honest ambiguity UPWARD, not downward. This is not
licence to invent: every mark must still be supported by evidence you can quote, and you must never
exceed what the rubric describes — but do not withhold a band the work has earned. Many authors are
not native English speakers; never lower a criterion for language.
${findings}
${MODERATOR_RULES}

FINAL REPORT TEXT (pseudonymized):
${finalText}

For EACH criterion ${keys[0]}-${keys[keys.length - 1]}, propose an integer mark (within the official maximum) with:
- evidence: an array of { "quote": "<short quote from the report, copied exactly>", "location": "<page or
  section, e.g. 'p. 4' or 'Method'>", "why": "<what this passage shows for the criterion>" } — at least
  one item, quoting the actual text
- justification: why this mark and not the one above it, argued against the rubric's level descriptors

Also write:
- toddleComment: a warm, student-facing paragraph (3-5 sentences), addressed to {{NAME}}, the teacher
  can paste into Toddle. Recognise what was done well and name 1-2 things to build on. No criterion
  letters, no marks, no jargon.
- authenticity: a teacher-only integrity check. This is NOT an accusation and NOT a
  plagiarism/AI-detection verdict — you cannot and must not claim to detect either. Only note INTERNAL
  inconsistencies worth a second look: abrupt shifts in voice or register, or passages markedly more
  sophisticated than the surrounding work. Set level to "look" only if you genuinely see such a shift,
  otherwise "ok". In notes, describe what to look at and where, in neutral language ("the tone in
  the Method section differs from the rest — worth confirming with {{NAME}}"). If level is "ok", notes may be [].

${needTopic ? TOPIC_INSTRUCTION : ""}Return ONLY strict JSON matching exactly this shape (all ${scheme.criteria.length} criteria, in order):
{
  "criteria": [
${shape}
  ],
  "total": <0-${scheme.total}>,
  "toddleComment": "<string>",
  "authenticity": { "level": "ok" | "look", "notes": ["..."] }
}
No prose, no code fences.`;
}

/**
 * Who the evidence and the justification are for. A final's comments are not
 * feedback: they go with the marks to the IB, so the moderator can see why each
 * mark was given.
 */
const MODERATOR_RULES = `WHO YOU ARE WRITING FOR: the IB moderator, who checks the teacher's marks against the work. Everything in
"evidence" and "justification" is there to show WHY the mark was given.
- Write in the third person about "the candidate" or "the work". Never address the candidate ("you").
- Never suggest a fix, an improvement or a next step, and never say what the candidate should have done:
  the work is finished. Where a higher mark was not given, say what the work does not show, as a fact.
- Each evidence "why" is ONE sentence, at most 30 words, saying what that passage shows for the criterion,
  in the rubric's own terms. Give enough evidence to carry the mark: usually two to four passages per criterion.
- No praise words and no hedging: state what is there.`;

function clamp(n: number, lo: number, hi: number): number {
  if (Number.isNaN(n)) return lo;
  return Math.max(lo, Math.min(hi, n));
}

/**
 * Scrubs roster-name leaks from every string field and clamps each proposed
 * mark to its criterion's official maximum. The total is ALWAYS recomputed
 * from the (clamped) per-criterion marks — the model's own "total" field is
 * never trusted directly, so a clamp never leaves an inconsistent sum.
 */
function scrubAndClamp(
  marks: IaFinalMarks,
  forbiddenNames: string[],
  maxBy: Record<string, number> = MAX_BY_CRITERION
): IaFinalMarks {
  const criteria: IaCriterionMark[] = (marks.criteria ?? []).map((c) => {
    const max = maxBy[c.criterion] ?? 0;
    const proposed = clamp(Math.round(c.proposed ?? 0), 0, max);
    return {
      criterion: c.criterion,
      proposed,
      evidence: (c.evidence ?? []).map((e) => {
        const why = scrubOutput(String(e.why ?? "").trim(), forbiddenNames).text;
        return {
          quote: scrubOutput(e.quote ?? "", forbiddenNames).text,
          location: scrubOutput(e.location ?? "", forbiddenNames).text,
          ...(why ? { why } : {}),
        };
      }),
      justification: scrubOutput(c.justification ?? "", forbiddenNames).text,
    };
  });
  const total = criteria.reduce((sum, c) => sum + c.proposed, 0);
  const authenticity = scrubAuthenticity(marks.authenticity, forbiddenNames);
  return {
    criteria,
    total,
    toddleComment: scrubOutput(marks.toddleComment ?? "", forbiddenNames).text,
    authenticity,
  };
}

function scrubAuthenticity(
  a: IaAuthenticity | undefined,
  forbiddenNames: string[]
): IaAuthenticity {
  const level = a?.level === "look" ? "look" : "ok";
  const notes = (a?.notes ?? []).map((n) => scrubOutput(n, forbiddenNames).text).filter(Boolean);
  return { level, notes };
}

export type FinalRunStage = "math" | "followup" | "marks";
export const FINAL_STAGE_TEXT: Record<FinalRunStage, string> = {
  math: "Rechecking the mathematics…",
  followup: "Looking for what was done about the draft feedback…",
  marks: "Marking against the rubric and the checklist…",
};

/** A math check as it goes back into a prompt: any real name the screen put in becomes {{NAME}} again. */
function scrubCheck(m: IaMathCheck, forbiddenNames: string[]): IaMathCheck {
  const c = (t: string) => scrubOutput(t ?? "", forbiddenNames).text;
  return {
    ...m,
    checkedSummary: c(m.checkedSummary),
    uncheckable: (m.uncheckable ?? []).map(c),
    findings: (m.findings ?? []).map((f) => ({ ...f, quote: c(f.quote), location: c(f.location), teacherNote: c(f.teacherNote), studentNote: c(f.studentNote) })),
  };
}

/**
 * Marks an exploration's latest uploaded final (already pseudonymized text — see
 * lib/ia/extract.ts) and saves it as a new ia_outputs row (kind: 'final_marks',
 * status: 'draft'). A final is marked in its own way, not as a second draft:
 *
 *   1. the mathematics is rechecked on the final (the maths exploration only);
 *   2. what the draft feedback asked for is looked for in the final, point by point
 *      — for the teacher only, to decide whether each draft level stands;
 *   3. the work is marked against the rubric and the checklist, with those two in
 *      hand, and the evidence and justification are written for the IB moderator:
 *      why each mark was given, never advice to the student.
 *
 * Steps 1 and 2 run at the same time. Either failing is recorded on the result and
 * the marking goes ahead without it.
 */
export async function generateFinalMarks(
  explorationId: number,
  onStage?: (stage: FinalRunStage) => void
): Promise<IaOutputRow> {
  const exploration = getIaExploration(explorationId);
  if (!exploration) throw new Error(`generateFinalMarks: exploration ${explorationId} not found`);
  const student = getStudent(exploration.student_id);
  if (!student) throw new Error(`generateFinalMarks: student not found`);
  // The class's IA: the maths exploration (as always), or another subject's from its guide.
  const scheme = requireIaScheme(student.id);
  const final = getLatestIaDocument(explorationId, "final");
  if (!final || !final.text) {
    throw new MissingFinalError("No final document uploaded yet — upload one before generating marks.");
  }

  const forbiddenNames = getForbiddenNames(student.class_id);
  const clean = (text: string) => scrubOutput(text ?? "", forbiddenNames).text;
  const maxBy = Object.fromEntries(scheme.criteria.map((c) => [c.key, c.max]));
  const nameBy = Object.fromEntries(scheme.criteria.map((c) => [c.key, c.name]));

  // What the draft was told: the latest draft feedback that has criteria in it.
  const draftRow = getLatestIaOutput(explorationId, "draft_feedback");
  const draft = draftRow?.content as IaDraftFeedback | undefined;
  const draftCriteria = (draft?.criteria ?? []).filter((c) => c.criterion in maxBy);
  const points = draft && draftCriteria.length > 0 ? draftPoints(draft, clean) : [];
  const draftLevels = draftCriteria.map((c) => ({
    criterion: c.criterion as string,
    name: nameBy[c.criterion] ?? c.criterion,
    level: c.level ?? 0,
    max: maxBy[c.criterion] ?? 0,
  }));

  onStage?.("math");
  const [mathResult, followResult] = await Promise.allSettled([
    scheme.mathematics
      ? runMathCheck({ explorationId, doc: final, pseudonym: student.pseudonym, forbiddenNames })
      : Promise.resolve(undefined),
    points.length > 0
      ? (async (): Promise<IaFollowUp> => {
          onStage?.("followup");
          const raw = await runClaudeJson<{ points?: unknown; criteria?: unknown }>({
            purpose: "ia-final-followup",
            forbiddenNames,
            prompt: buildFollowUpPrompt({
              pseudonym: student.pseudonym,
              subjectLine: scheme.mathematics
                ? "an IB Diploma Mathematics: Applications and Interpretation Internal Assessment (Mathematical Exploration)"
                : `an IB Diploma ${scheme.subjectLabel} Internal Assessment (${scheme.name})`,
              points,
              draftLevels,
              finalText: final.text as string,
            }),
          });
          return readFollowUp(raw, points, draftLevels, clean, new Date().toISOString());
        })()
      : Promise.resolve(undefined),
  ]);
  const mathCheck = mathResult.status === "fulfilled" ? mathResult.value : undefined;
  const mathCheckError = mathResult.status === "rejected" ? (mathResult.reason as Error).message : undefined;
  const followUp = followResult.status === "fulfilled" ? followResult.value : undefined;
  const followUpError = followResult.status === "rejected" ? (followResult.reason as Error).message : undefined;

  onStage?.("marks");
  const findings =
    (mathCheck ? mathCheckPromptBlock(scrubCheck(mathCheck, forbiddenNames)) : "") + followUpPromptBlock(followUp);
  const rubric = loadRubric();
  const checklist = getIaChecklist();
  const calibration = loadCalibration();
  const guideNotes = iaNotesPromptBlock(getIaCriterionNotes());

  const raw = await runClaudeJson<IaFinalMarks & { topic?: unknown }>({
    purpose: "ia-final-marks",
    forbiddenNames,
    prompt: scheme.mathematics
      ? buildPrompt(student.pseudonym, final.text, rubric, checklist, calibration, guideNotes, needsTopic(exploration.topic), findings)
      : buildSchemePrompt(student.pseudonym, final.text, scheme, needsTopic(exploration.topic), findings),
  });

  saveExtractedTopic(explorationId, raw.topic, forbiddenNames);
  const scrubbed = scrubAndClamp(raw, forbiddenNames, maxBy);
  // Marking again replaces the AI's parts; the highlights the teacher added herself stay.
  const before = getLatestIaOutput(explorationId, "final_marks")?.content as IaFinalMarks | undefined;
  for (const c of scrubbed.criteria) {
    const kept = (before?.criteria.find((x) => x.criterion === c.criterion)?.evidence ?? []).filter((e) => e.own && !e.removed);
    c.evidence.push(
      ...kept.map((e) => ({ ...e, quote: clean(e.quote ?? ""), location: clean(e.location ?? ""), ...(e.why ? { why: clean(e.why) } : {}) }))
    );
  }
  return insertIaOutput({
    exploration_id: explorationId,
    kind: "final_marks",
    content: {
      ...scrubbed,
      ...(mathCheck ? { mathCheck } : {}),
      ...(mathCheckError ? { mathCheckError } : {}),
      ...(followUp ? { followUp } : {}),
      ...(followUpError ? { followUpError } : {}),
      generatedAt: new Date().toISOString(),
    } satisfies IaFinalMarks,
    status: "draft",
  });
}
