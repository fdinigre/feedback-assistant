import "server-only";

import fs from "node:fs";
import path from "node:path";
import { runClaudeJson } from "@/lib/pipeline/run";
import { getForbiddenNames, scrubOutput } from "@/lib/pipeline/guards";
import {
  getIaChecklist,
  getIaCriterionNotes,
  getIaItemMeanings,
  getIaExploration,
  getLatestIaOutput,
  updateIaOutputContent,
  getLatestIaDocument,
  getStudent,
  insertIaOutput,
} from "@/lib/db/queries";
import { IA_NOTE_KEYS, iaNotesPromptBlock, type IaCriterionNotes } from "@/lib/ia/criterion-notes";
import { needsTopic, saveExtractedTopic, TOPIC_INSTRUCTION } from "@/lib/ia/topic";
import { allRubricItems, parseRubricItems, rubricItemsPromptBlock, type RubricCriterion } from "@/lib/ia/rubric-items";
import { mathCheckPromptBlock, runMathCheck } from "@/lib/ia/math-check";
import { teacherMarkingPromptBlock } from "@/lib/ia/calibration";
import { IA_CRITERIA } from "@/lib/types";
import type { IaChecklistMark, IaCriterionKey, IaDraftCriterionFeedback, IaDraftFeedback, IaMathCheck, IaOutputRow } from "@/lib/types";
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

/** Thrown when no draft document has been uploaded yet — the precondition for this call. */
export class MissingDraftError extends Error {}

/** The class's IA criteria; the maths exploration's when none is given (as always). */
type Criteria = { key: string; name: string; max: number }[];
const MATHS_CRITERIA: Criteria = IA_CRITERIA.map((c) => ({ key: c.key, name: c.name, max: c.max }));

function criteriaSummary(criteria: Criteria = MATHS_CRITERIA): string {
  return criteria.map((c) => `${c.key} (${c.name}) — max ${c.max}`).join("; ");
}

/** "five" for the maths exploration, as the prompts always said. */
function countWord(n: number): string {
  return ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight"][n] ?? String(n);
}

function checklistBlock(checklist: string): string {
  const trimmed = checklist.trim();
  if (!trimmed) return "";
  return `\nTEACHER'S PERSONAL CHECKLIST (apply this in addition to the rubric; where it is more
specific than the rubric, follow it):\n${trimmed}\n`;
}

/** The teacher's annotated rubric cut down to one criterion (its heading line to the next one). */
export function rubricSectionFor(rubric: string, key: string): string {
  const lines = rubric.replace(/\r/g, "").split("\n");
  const isHeading = (l: string) => /^[A-E]:\s/.test(l);
  const from = lines.findIndex((l) => l.startsWith(`${key}:`) && isHeading(l));
  if (from < 0) return rubric;
  let to = lines.length;
  for (let i = from + 1; i < lines.length; i++) if (isHeading(lines[i])) { to = i; break; }
  return lines.slice(from, to).join("\n").trim();
}

/** The IB guide notes for one criterion (plus the general ones). */
function notesFor(notes: IaCriterionNotes, key: string): string {
  const pick = { ...notes } as Record<string, string>;
  for (const k of Object.keys(pick)) if (k !== "General" && k !== key) pick[k] = "";
  return iaNotesPromptBlock(pick as IaCriterionNotes);
}

function stance(pseudonym: string, scheme?: IaSchemeInfo): string {
  if (scheme && !scheme.mathematics) {
    return `You are giving IB Diploma ${scheme.subjectLabel} Internal Assessment (${scheme.name}) DRAFT feedback.
Author pseudonym: ${pseudonym}. This is the ONLY formal feedback round the IB permits before final
submission — be thorough, specific, and actionable. The teacher will review and pass this on to the
author, so refer to them ONLY as {{NAME}} — never write any other name.

DRAFT STANCE — this is the moment to be demanding: surface every meaningful improvement that could
lift a band, even small ones, and describe the current level honestly (the final marking round is the
generous one; the draft is where you push). BUT judge the ${scheme.subjectLabel.toLowerCase()}, not the English — many authors are
not native English speakers, so never lower a criterion for grammar or phrasing.`;
  }
  return `You are giving IB Diploma Mathematics: Applications and Interpretation SL Internal Assessment
(Mathematical Exploration) DRAFT feedback. Author pseudonym: ${pseudonym}. This is the ONLY formal
feedback round the IB permits before final submission — be thorough, specific, and actionable. The
teacher will review and pass this on to the author, so refer to them ONLY as {{NAME}} — never write
any other name.

DRAFT STANCE — this is the moment to be demanding: surface every meaningful improvement that could
lift a band, even small ones, and describe the current level honestly (the final marking round is the
generous one; the draft is where you push). BUT judge the mathematics, not the English — most authors
are not native English speakers, so never lower a criterion for grammar or phrasing (see the
calibration notes).`;
}

/**
 * One criterion's prompt. The criteria are judged in parallel, one call each, so a
 * call carries only its own criterion's rubric, guide notes and checklist items (and
 * the math check for B and E) beside the full draft and the calibration notes.
 */
function buildCriterionPrompt(args: {
  key: string;
  pseudonym: string;
  draftText: string;
  rubric: string;
  checklist: string;
  calibration: string;
  notes: IaCriterionNotes;
  rubricItems: RubricCriterion[];
  meanings: Record<string, string>;
  mathBlock: string;
  teacherMarking: string;
  /** The class's IA; left out for the maths exploration, whose prompt is unchanged. */
  scheme?: IaSchemeInfo;
}): string {
  const { key, pseudonym, draftText, rubric, checklist, calibration, notes, rubricItems, meanings, mathBlock, teacherMarking, scheme } = args;
  const maths = !scheme || scheme.mathematics;
  const criteria = scheme ? scheme.criteria : MATHS_CRITERIA;
  const def = criteria.find((c) => c.key === key)!;
  const items = rubricItemsPromptBlock(rubricItems.filter((c) => c.criterion === key), meanings);
  return `${stance(pseudonym, scheme)}

You are judging ONE criterion: ${key} (${def.name}) — max ${def.max}. The other criteria (${criteriaSummary(criteria)})
are judged separately; a problem that belongs to another criterion is counted THERE, not here${
    maths
      ? ` (see
"Penalise each problem once" in the calibration notes)`
      : ""
  }, so name it only in passing if at all.

${maths ? "TEACHER'S ANNOTATED RUBRIC" : "RUBRIC (from the subject guide)"} FOR CRITERION ${key} (primary reference — use ITS descriptors, not a generic IB rubric):
${rubricSectionFor(rubric, key)}
${notesFor(notes, key)}${checklistBlock(checklist)}${calibration ? `\nTEACHER'S CALIBRATED STANDARDS (what each top band looks like; apply with the rubric):\n${calibration}\n` : ""}
RUBRIC CHECKLIST ITEMS for criterion ${key} (every bullet of the rubric above, each with an id):
${items}

${teacherMarking}DRAFT ${maths ? "EXPLORATION" : "REPORT"} TEXT (pseudonymized):
${draftText}
${maths && (key === "B" || key === "E") ? mathBlock : ""}
Decide the level the draft CURRENTLY evidences for criterion ${key} and justify it against the rubric,
then say exactly how to reach the next band. Provide:
- level: an integer 0..${def.max} — the level the draft currently earns on the evidence available
- evidence: an array of { "quote": "<short verbatim quote from the draft>", "location": "<page or
  section, e.g. 'p. 3' or 'Reflection'>", "why": "<one sentence: what this quote shows for the
  criterion, naming the rubric descriptor it meets or falls short of — e.g. 'States the aim and
  rationale up front, so the reader knows where the exploration is going.' Never mention level
  numbers, bands or marks: the student may read it>", "kind": "strength" | "issue" } — at least one
  item; each quote MUST appear in the draft text above. "issue" marks a place the author should fix
  or rethink (only issues are highlighted on the student's copy); "strength" marks what already
  works. This is the evidence that grounds the level you chose.
- strengths: what is already working for this criterion, citing the evidence above
- gaps: what is missing to reach the NEXT band up, naming the SPECIFIC rubric descriptor for that
  higher level
- suggestions: concrete, actionable fixes the author can make before final submission to close those
  gaps. ${
    maths
      ? `Where a method or idea from the Mathematics: Applications and Interpretation SL syllabus would
  suit the data or the question better than what was used, or is missing (Spearman's rank for a
  monotonic non-linear relationship, an outlier check before fitting, a significance test, another
  model family…), NAME it in a suggestion and say why — the student feedback is written from these`
      : `Where a method, technique or idea from the ${scheme!.subjectLabel} course would suit the question or
  the data better than what was used, or is missing, NAME it in a suggestion and say why — the student
  feedback is written from these`
  }
- checklist: the RUBRIC CHECKLIST ITEMS above whose statement is TRUE of the draft — "evident" when
  fully true, "partly" when partly true. Read each item as a statement about the draft, negative ones
  included: "No aim or rationale." is evident when the draft has no aim. Leave out every item that is
  not true of the draft. For an "evident" item give ONLY { "id": "<its id>", "status": "evident" } —
  NO quote, NO location, NO explanation; an evident item with a quote is wrong output. For a "partly"
  item give { "id": "<its id>", "status": "partly", "quote": "<short verbatim quote from the draft
  showing it, or "" when the item is about something missing>", "location": "<page or section, or "">",
  "why": "<one sentence: what is there and what is missing — specific to the draft, never a level
  number>" }. Every quote MUST appear in the draft text above. Where the teacher has written what an
  item means, judge it by that meaning, not by the item's wording alone.

Return ONLY strict JSON matching exactly this shape:
{ "criterion": "${key}", "level": <0-${def.max}>, "evidence": [{ "quote": "...", "location": "...", "why": "...", "kind": "issue" }], "strengths": ["..."], "gaps": ["..."], "suggestions": ["..."], "checklist": [{ "id": "...", "status": "evident" }, { "id": "...", "status": "partly", "quote": "...", "location": "...", "why": "..." }] }
No prose, no code fences.`;
}

/** The cover note and the first student comment, written from the five judgements (short, fast). */
function buildSummaryPrompt(
  pseudonym: string,
  criteria: IaDraftCriterionFeedback[],
  needTopic: boolean,
  draftHead: string,
  scheme?: IaSchemeInfo
): string {
  const defs = scheme ? scheme.criteria : MATHS_CRITERIA;
  const outOf = scheme ? scheme.total : 20;
  const total = criteria.reduce((s, c) => s + (c.level ?? 0), 0);
  const blocks = criteria
    .map((c) => {
      const def = defs.find((x) => x.key === c.criterion);
      return `${c.criterion} (${def?.name}): ${c.level}/${def?.max}\n  Strengths: ${c.strengths.join(" | ")}\n  Gaps: ${c.gaps.join(" | ")}\n  Suggestions: ${c.suggestions.join(" | ")}`;
    })
    .join("\n");
  return `${stance(pseudonym, scheme)}

The ${countWord(defs.length)} criteria have been judged (below). Current evidence: ${criteria.map((c) => `${c.criterion} ${c.level}`).join(", ")} = ${total}/${outOf}.

${blocks}

Write:
- summary: a short overall cover note for the teacher (2-4 sentences): the current levels and the main
  things holding the draft back.
- toddleComment: a warm, encouraging, student-facing paragraph (3-5 sentences) the teacher can paste
  into Toddle, addressed to {{NAME}}. Name the 1-2 most important next steps in plain language. No
  criterion letters, no marks, no jargon, and never say what would raise a level.
${needTopic ? `${TOPIC_INSTRUCTION}The start of the paper, for the title:\n${draftHead}\n` : ""}
Return ONLY strict JSON: { "summary": "<string>", "toddleComment": "<string>"${needTopic ? ', "topic": "<string>"' : ""} }
No prose, no code fences.`;
}

function clampLevel(n: number, max: number): number {
  if (Number.isNaN(n)) return 0;
  return Math.max(0, Math.min(max, Math.round(n)));
}

function scrubChecklist(
  criterion: string,
  marks: unknown,
  knownIds: Set<string>,
  forbiddenNames: string[]
): IaChecklistMark[] {
  if (!Array.isArray(marks)) return [];
  const seen = new Set<string>();
  const out: IaChecklistMark[] = [];
  for (const m of marks as Partial<IaChecklistMark>[]) {
    const id = String(m?.id ?? "").trim();
    // Only real items of this criterion, once each, with a status the screen knows.
    if (!knownIds.has(id) || !id.startsWith(criterion) || seen.has(id)) continue;
    if (m.status !== "evident" && m.status !== "partly") continue;
    seen.add(id);
    out.push({
      id,
      status: m.status,
      quote: scrubOutput(m.quote ?? "", forbiddenNames).text,
      location: scrubOutput(m.location ?? "", forbiddenNames).text,
      ...(m.why?.trim() ? { why: scrubOutput(m.why, forbiddenNames).text } : {}),
    });
  }
  return out;
}

/**
 * A regenerated draft feedback keeps what the teacher wrote on the previous one:
 * each criterion's comment, and each checklist item's status override and comment.
 */
export function carryTeacherInput(next: IaDraftFeedback, previous: IaDraftFeedback | undefined): IaDraftFeedback {
  if (!previous) return next;
  return {
    ...next,
    criteria: next.criteria.map((c) => {
      const old = previous.criteria?.find((p) => p.criterion === c.criterion);
      if (!old) return c;
      const byId = new Map((c.checklist ?? []).map((m) => [m.id, { ...m }]));
      for (const om of old.checklist ?? []) {
        if (!om.teacherStatus && !om.comment) continue;
        const m: IaChecklistMark = byId.get(om.id) ?? { id: om.id };
        // An override the new judgement now agrees with is no longer an override.
        if (om.teacherStatus && om.teacherStatus !== (m.status ?? "not_evident")) m.teacherStatus = om.teacherStatus;
        if (om.comment) m.comment = om.comment;
        byId.set(om.id, m);
      }
      return {
        ...c,
        checklist: [...byId.values()],
        ...(old.teacherComment ? { teacherComment: old.teacherComment } : {}),
        // Her own highlights stay through a new run; the AI's quotes are new, so a removal is not carried.
        ...(old.ownHighlights?.length ? { ownHighlights: old.ownHighlights } : {}),
      };
    }),
  };
}

function scrubDraftFeedback(
  fb: IaDraftFeedback,
  forbiddenNames: string[],
  knownIds: Set<string> = new Set(),
  /** The class's IA criteria, for each level's maximum; the maths exploration's by default. */
  defs: Criteria = MATHS_CRITERIA
): IaDraftFeedback {

  const criteria: IaDraftCriterionFeedback[] = (fb.criteria ?? []).map((c) => ({
    criterion: c.criterion,
    level: clampLevel(c.level ?? 0, defs.find((x) => x.key === c.criterion)?.max ?? 0),
    evidence: (c.evidence ?? []).map((e) => ({
      quote: scrubOutput(e.quote ?? "", forbiddenNames).text,
      location: scrubOutput(e.location ?? "", forbiddenNames).text,
      ...(e.why?.trim() ? { why: scrubOutput(e.why, forbiddenNames).text } : {}),
      ...(e.kind === "issue" || e.kind === "strength" ? { kind: e.kind } : {}),
    })),
    strengths: (c.strengths ?? []).map((s) => scrubOutput(s, forbiddenNames).text),
    gaps: (c.gaps ?? []).map((s) => scrubOutput(s, forbiddenNames).text),
    suggestions: (c.suggestions ?? []).map((s) => scrubOutput(s, forbiddenNames).text),
    checklist: scrubChecklist(c.criterion, c.checklist, knownIds, forbiddenNames),
  }));
  return {
    criteria,
    summary: scrubOutput(fb.summary ?? "", forbiddenNames).text,
    toddleComment: scrubOutput(fb.toddleComment ?? "", forbiddenNames).text,
  };
}

/**
 * Generates draft feedback for an exploration's latest uploaded draft
 * document (must already be pseudonymized text — see lib/ia/extract.ts) and
 * persists it as a new ia_outputs row (kind: 'draft_feedback', status: 'draft').
 */
export async function generateDraftFeedback(explorationId: number, onStage?: (stage: "math" | "criteria" | "summary") => void): Promise<IaOutputRow> {
  const exploration = getIaExploration(explorationId);
  if (!exploration) throw new Error(`generateDraftFeedback: exploration ${explorationId} not found`);
  const student = getStudent(exploration.student_id);
  if (!student) throw new Error(`generateDraftFeedback: student not found`);
  // The class's IA: the maths exploration (everything as always), or another subject's.
  const scheme = requireIaScheme(student.id);
  const maths = scheme.mathematics;
  const draft = getLatestIaDocument(explorationId, "draft");
  if (!draft || !draft.text) {
    throw new MissingDraftError("No draft document uploaded yet — upload one before generating feedback.");
  }

  const forbiddenNames = getForbiddenNames(student.class_id);
  const rubric = maths ? loadRubric() : (scheme.rubric ?? "");
  // Her checklist, calibration notes, guide notes and item meanings are for the maths exploration.
  const checklist = maths ? getIaChecklist() : "";
  const calibration = maths ? loadCalibration() : "";
  const rubricItems = parseRubricItems(rubric);
  const knownIds = new Set(allRubricItems(rubricItems).keys());

  const previous = getLatestIaOutput(explorationId, "draft_feedback")?.content as IaDraftFeedback | undefined;

  // The mathematics is checked first, on the page images, so criterion E can use it.
  // A check already done on this same draft is reused (with the teacher's edits to
  // it); "Run math check" redoes it on purpose. If it fails, the rest of the
  // feedback still goes ahead and the screen says so.
  let mathCheck: IaMathCheck | undefined = reusableMathCheck(previous, draft.id);
  let mathCheckError: string | undefined;
  if (!mathCheck && maths) {
    onStage?.("math");
    try {
      mathCheck = await runMathCheck({ explorationId, doc: draft, pseudonym: student.pseudonym, forbiddenNames });
    } catch (err) {
      mathCheckError = (err as Error).message;
    }
  }

  // The five criteria are judged at once, one call each (five short answers in
  // parallel take a fraction of the time of one long one), then a short call writes
  // the cover note and the student comment from them.
  const mathBlock = mathCheckPromptBlock(mathCheck && scrubMathCheck(mathCheck, forbiddenNames));
  // The guide notes are the maths exploration's; another subject's rubric carries its own descriptors.
  const notes = maths
    ? getIaCriterionNotes()
    : (Object.fromEntries(IA_NOTE_KEYS.map((k) => [k, ""])) as IaCriterionNotes);
  const meanings = maths ? getIaItemMeanings() : {};
  const teacherMarking = teacherMarkingPromptBlock(exploration.teacher_marking);
  onStage?.("criteria");
  const judged = await Promise.all(
    scheme.criteria.map((c) =>
      runClaudeJson<IaDraftCriterionFeedback>({
        purpose: `ia-draft-feedback-${c.key}`,
        forbiddenNames,
        prompt: buildCriterionPrompt({
          key: c.key,
          pseudonym: student.pseudonym,
          draftText: draft.text!,
          rubric,
          checklist,
          calibration,
          notes,
          rubricItems,
          meanings,
          mathBlock,
          teacherMarking,
          ...(maths ? {} : { scheme }),
        }),
      }).then((r) => ({ ...r, criterion: c.key as IaCriterionKey }))
    )
  );
  const needTopic = needsTopic(exploration.topic);
  onStage?.("summary");
  const cover = await runClaudeJson<{ summary?: string; toddleComment?: string; topic?: unknown }>({
    purpose: "ia-draft-feedback-summary",
    forbiddenNames,
    prompt: buildSummaryPrompt(student.pseudonym, judged, needTopic, draft.text!.slice(0, 1500), maths ? undefined : scheme),
    model: "sonnet",
  });
  const raw: IaDraftFeedback & { topic?: unknown } = {
    criteria: judged,
    summary: cover.summary ?? "",
    toddleComment: cover.toddleComment ?? "",
    ...(needTopic ? { topic: cover.topic } : {}),
  };

  saveExtractedTopic(explorationId, raw.topic, forbiddenNames);

  const scrubbed = carryTeacherInput(scrubDraftFeedback(raw, forbiddenNames, knownIds, scheme.criteria), previous);
  return insertIaOutput({
    exploration_id: explorationId,
    kind: "draft_feedback",
    content: {
      ...scrubbed,
      ...(mathCheck ? { mathCheck } : {}),
      ...(mathCheckError ? { mathCheckError } : {}),
      generatedAt: new Date().toISOString(),
      mathCheckedAtGeneration: mathCheck ? (mathCheck.checkedAt ?? null) : null,
    },
    status: "draft",
  });
}

/** The previous math check, if it was run on this same uploaded draft. */
export function reusableMathCheck(previous: IaDraftFeedback | undefined, draftId: number): IaMathCheck | undefined {
  const m = previous?.mathCheck;
  return m && m.documentId === draftId ? m : undefined;
}

/**
 * Runs only the math check on the latest draft and stores it with the latest draft
 * feedback (replacing any earlier check or error), or as a feedback row of its own
 * when there is none yet — the criteria then come with "Generate draft feedback",
 * which reuses this check. Throws when the check fails, so the screen can say so.
 */
export async function generateMathCheckOnly(explorationId: number): Promise<IaOutputRow> {
  const exploration = getIaExploration(explorationId);
  if (!exploration) throw new Error(`generateMathCheckOnly: exploration ${explorationId} not found`);
  const student = getStudent(exploration.student_id);
  if (!student) throw new Error(`generateMathCheckOnly: student not found`);
  // The math check is for the maths exploration.
  if (!requireIaScheme(student.id).mathematics) throw new Error("The math check is only for the mathematics exploration.");
  const draft = getLatestIaDocument(explorationId, "draft");
  if (!draft || !draft.text) {
    throw new MissingDraftError("No draft document uploaded yet — upload one before running the math check.");
  }
  const forbiddenNames = getForbiddenNames(student.class_id);
  const mathCheck = await runMathCheck({ explorationId, doc: draft, pseudonym: student.pseudonym, forbiddenNames });

  const latest = getLatestIaOutput(explorationId, "draft_feedback");
  if (latest) {
    const content = { ...(latest.content as IaDraftFeedback), mathCheck };
    delete content.mathCheckError;
    const updated = updateIaOutputContent(latest.id, content);
    if (updated) return updated;
  }
  return insertIaOutput({
    exploration_id: explorationId,
    kind: "draft_feedback",
    content: { criteria: [], summary: "", mathCheck } satisfies IaDraftFeedback,
    status: "draft",
  });
}

/**
 * A math check as it goes back into a prompt. A reused check was saved from the
 * screen, where {{NAME}} had already been turned back into the student's real
 * name; scrubbing turns it into {{NAME}} again, so the prompt's privacy guard
 * passes instead of stopping the whole run.
 */
function scrubMathCheck(m: IaMathCheck, forbiddenNames: string[]): IaMathCheck {
  const c = (t: string) => scrubOutput(t ?? "", forbiddenNames).text;
  return {
    ...m,
    checkedSummary: c(m.checkedSummary),
    uncheckable: m.uncheckable.map(c),
    checked: m.checked?.map((x) => ({ location: c(x.location), what: c(x.what) })),
    findings: m.findings.map((f) => ({ ...f, quote: c(f.quote), location: c(f.location), teacherNote: c(f.teacherNote), studentNote: c(f.studentNote) })),
  };
}
