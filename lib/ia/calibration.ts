import "server-only";

import { previewOn } from "@/lib/db/preview";
import fs from "node:fs";
import path from "node:path";
import { runClaudeJson } from "@/lib/pipeline/run";
import { getForbiddenNames, scrubOutput } from "@/lib/pipeline/guards";
import {
  getIaExploration,
  getLatestIaOutput,
  getStudent,
  updateIaExplorationCalibrationReview,
} from "@/lib/db/queries";
import { IA_CRITERIA } from "@/lib/types";
import type { IaCalibrationReview, IaCriterionKey, IaDraftFeedback, IaNoteScope } from "@/lib/types";
import { requireIaScheme } from "@/lib/ia/scheme";

const CALIBRATION_PATH = path.join(process.cwd(), "specs", "reference", "ia-calibration-notes.md");
const ADDITIONS_HEADING = "## Calibration notes added from the tool";

export class MissingFeedbackError extends Error {}

const NAME_BY: Record<string, string> = Object.fromEntries(IA_CRITERIA.map((c) => [c.key, c.name]));
const MAX_BY: Record<string, number> = Object.fromEntries(IA_CRITERIA.map((c) => [c.key, c.max]));
const SCOPES: IaNoteScope[] = ["General", "A", "B", "C", "D", "E"];

/**
 * The teacher's marking as the generator's prompts carry it. Her levels and reasons
 * are the standard for THIS draft; the calibration notes carry what generalises.
 */
export function teacherMarkingPromptBlock(marking: string | null | undefined): string {
  const t = (marking ?? "").trim();
  if (!t) return "";
  return `\nTEACHER'S OWN MARKING AND INSTRUCTIONS FOR THIS DRAFT (she has graded this draft herself; where she
gives a level or a reason for a criterion, it is authoritative — match it and ground the feedback in her
reasons, quoting the draft where they apply; where she gives an instruction, follow it):
${t}\n`;
}

function toolBlock(fb: IaDraftFeedback, s: (t: string) => string): string {
  return fb.criteria
    .map((c) => {
      const lines = [`### ${c.criterion} — ${NAME_BY[c.criterion]}: tool level ${c.level} / ${MAX_BY[c.criterion]}`];
      const list = (label: string, xs: string[]) => {
        const ys = (xs ?? []).map(s).filter((x) => x.trim());
        if (ys.length) lines.push(`${label}:\n${ys.map((x) => `- ${x}`).join("\n")}`);
      };
      list("Strengths", c.strengths);
      list("Gaps", c.gaps);
      list("Suggestions", c.suggestions);
      const ev = (c.evidence ?? []).filter((e) => e.quote?.trim());
      if (ev.length) lines.push(`Evidence:\n${ev.map((e) => `- [${e.kind ?? "evidence"}] ${s(e.location)}: "${s(e.quote)}"${e.why ? ` — ${s(e.why)}` : ""}`).join("\n")}`);
      return lines.join("\n");
    })
    .join("\n\n");
}

function buildPrompt(pseudonym: string, marking: string, fb: IaDraftFeedback, existingNotes: string, s: (t: string) => string): string {
  const total = fb.criteria.reduce((sum, c) => sum + (c.level ?? 0), 0);
  return `You are calibrating an AI marking tool for IB Diploma Mathematics: Applications and Interpretation SL
Internal Assessments (Mathematical Explorations) against its teacher. She marked a draft herself; the tool
marked the same draft. Author pseudonym: ${pseudonym}; refer to the author only as "the author".

Criteria and maxima: ${IA_CRITERIA.map((c) => `${c.key} (${c.name}) — max ${c.max}`).join("; ")}.

THE TEACHER'S MARKING AND NOTES (her levels and reasons are the standard; read them carefully — a level may
be written as "B 3/4", "C: 1", "E 2/6" or in words):
${s(marking)}

THE TOOL'S FEEDBACK on the same draft (tool total ${total}/20):
${toolBlock(fb, s)}

THE CALIBRATION NOTES THE TOOL ALREADY HAS (do not propose a note that only restates one of these; a
sharper, more specific version of an existing note is fine and should say what it sharpens):
${existingNotes}

Do the comparison per criterion, then look for the patterns behind the differences, then propose
calibration notes. A calibration note is a durable, general rule in the teacher's marking standard,
written so it applies to ANY exploration (never mention this author, topic or data): what to look for,
how to weigh it, which criterion it belongs to, and how it moves the level. Include a note only when
the difference reveals a standard the tool does not yet have or applies wrongly; a one-off slip of the
tool is not a calibration note.

Return ONLY strict JSON of exactly this shape:
{
  "criteria": [
    { "criterion": "A", "teacherLevel": <integer or null>, "toolLevel": <integer>,
      "verdict": "agree" | "tool-higher" | "tool-lower" | "unclear",
      "teacherReasons": "<her reasons, condensed, in her terms>",
      "toolReasons": "<what the tool based its level on, condensed>",
      "differences": ["<one specific divergence: what the tool missed, over-credited, contradicted or filed under the wrong criterion>", ...] },
    ... B, C, D, E in order
  ],
  "rootCauses": ["<a pattern behind several differences, e.g. 'the tool treats arithmetic correctness as the lever for E'>", ...],
  "proposedNotes": [
    { "criterion": "General" | "A" | "B" | "C" | "D" | "E", "note": "<the rule, general, imperative, 1-3 sentences>", "rationale": "<which difference it comes from, one sentence>" },
    ...
  ]
}
"agree" when the levels match; "unclear" when her notes give no level for the criterion. No prose, no code fences.`;
}

/** The notes block already in the calibration file, for the prompt (whole file, it is short). */
function existingNotes(): string {
  try {
    return fs.readFileSync(CALIBRATION_PATH, "utf-8");
  } catch {
    return "(none)";
  }
}

export async function compareWithTeacherMarking(explorationId: number): Promise<IaCalibrationReview> {
  const exploration = getIaExploration(explorationId);
  if (!exploration) throw new Error(`compareWithTeacherMarking: exploration ${explorationId} not found`);
  const student = getStudent(exploration.student_id);
  if (!student) throw new Error(`compareWithTeacherMarking: student not found`);
  // The calibration notes it writes to are the maths exploration's.
  if (!requireIaScheme(student.id).mathematics) {
    throw new MissingFeedbackError("Comparing with your marking feeds the maths exploration's calibration notes; it is not available for this subject yet.");
  }
  const marking = (exploration.teacher_marking ?? "").trim();
  if (!marking) throw new MissingFeedbackError("Write your own marking of this draft first (levels and reasons), then compare.");
  const latest = getLatestIaOutput(explorationId, "draft_feedback");
  const fb = latest?.content as IaDraftFeedback | undefined;
  if (!fb || (fb.criteria?.length ?? 0) === 0) throw new MissingFeedbackError("Generate the draft feedback first — there is nothing to compare with yet.");

  const forbiddenNames = getForbiddenNames(student.class_id);
  const s = (t: string) => scrubOutput(t ?? "", forbiddenNames).text;

  const raw = await runClaudeJson<Partial<IaCalibrationReview>>({
    purpose: "ia-calibration-compare",
    forbiddenNames,
    prompt: buildPrompt(student.pseudonym, marking, fb, existingNotes(), s),
  });

  const keys = new Set<string>(IA_CRITERIA.map((c) => c.key));
  const byKey = new Map((raw.criteria ?? []).map((c) => [String(c.criterion), c]));
  const review: IaCalibrationReview = {
    comparedAt: new Date().toISOString(),
    feedbackGeneratedAt: fb.generatedAt ?? null,
    criteria: fb.criteria.map((c) => {
      const r = byKey.get(c.criterion);
      const tl = typeof r?.teacherLevel === "number" && Number.isFinite(r.teacherLevel) ? Math.round(r.teacherLevel) : null;
      const verdict = (["agree", "tool-higher", "tool-lower", "unclear"] as const).includes(r?.verdict as never)
        ? (r!.verdict as IaCalibrationReview["criteria"][number]["verdict"])
        : tl == null ? "unclear" : tl === c.level ? "agree" : c.level > tl ? "tool-higher" : "tool-lower";
      return {
        criterion: c.criterion as IaCriterionKey,
        teacherLevel: tl,
        toolLevel: c.level,
        verdict,
        teacherReasons: s(String(r?.teacherReasons ?? "")),
        toolReasons: s(String(r?.toolReasons ?? "")),
        differences: (Array.isArray(r?.differences) ? r!.differences : []).map((d) => s(String(d))).filter(Boolean),
      };
    }),
    rootCauses: (Array.isArray(raw.rootCauses) ? raw.rootCauses : []).map((x) => s(String(x))).filter(Boolean),
    proposedNotes: (Array.isArray(raw.proposedNotes) ? raw.proposedNotes : [])
      .map((n) => ({
        criterion: (SCOPES as string[]).includes(String(n?.criterion)) ? (n!.criterion as IaNoteScope) : ("General" as IaNoteScope),
        note: s(String(n?.note ?? "")).trim(),
        rationale: s(String(n?.rationale ?? "")).trim(),
      }))
      .filter((n) => n.note && keys.size > 0),
  };
  updateIaExplorationCalibrationReview(explorationId, review);
  return review;
}

/**
 * Appends chosen notes to the calibration file, under one heading, each with its
 * scope and the day; the prompts read the file fresh on every run. Returns the
 * review with those notes marked applied.
 */
export function applyCalibrationNotes(explorationId: number, indexes: number[]): IaCalibrationReview {
  const exploration = getIaExploration(explorationId);
  const review = exploration?.calibration_review ? (JSON.parse(exploration.calibration_review) as IaCalibrationReview) : null;
  if (!review) throw new MissingFeedbackError("Run the comparison first.");
  const chosen = indexes.map((i) => review.proposedNotes[i]).filter((n) => n && !n.applied);
  if (chosen.length === 0) return review;
  // The notes file is the app's own, shared with the real data: the preview never writes to it.
  if (previewOn()) throw new MissingFeedbackError("Calibration notes cannot be added in the preview.");

  let file = "";
  try {
    file = fs.readFileSync(CALIBRATION_PATH, "utf-8");
  } catch {
    file = "# IA marking calibration notes (Mathematics AI SL — Exploration)\n";
  }
  if (!file.includes(ADDITIONS_HEADING)) {
    file = `${file.trimEnd()}\n\n${ADDITIONS_HEADING}\nRules the teacher confirmed after comparing her own marking of a draft with the tool's\n(anonymised; newest last).\n`;
  }
  const day = new Date().toISOString().slice(0, 10);
  const lines = chosen.map((n) => `- **${n.criterion === "General" ? "All criteria" : `${n.criterion} (${NAME_BY[n.criterion]})`}** — ${n.note} _(added ${day})_`);
  file = `${file.trimEnd()}\n${lines.join("\n")}\n`;
  fs.writeFileSync(CALIBRATION_PATH, file, "utf-8");

  const next: IaCalibrationReview = {
    ...review,
    proposedNotes: review.proposedNotes.map((n, i) => (indexes.includes(i) ? { ...n, applied: true } : n)),
  };
  updateIaExplorationCalibrationReview(explorationId, next);
  return next;
}
