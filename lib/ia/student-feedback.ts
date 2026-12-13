import "server-only";

import fs from "node:fs";
import path from "node:path";
import { runClaudeJson } from "@/lib/pipeline/run";
import { getForbiddenNames, scrubOutput } from "@/lib/pipeline/guards";
import { getIaExploration, getLatestIaOutput, getStudent, updateIaOutputContent, updateIaOutputStatus } from "@/lib/db/queries";
import { teacherMarkingPromptBlock } from "@/lib/ia/calibration";
import { parseRubricItems, type RubricCriterion } from "@/lib/ia/rubric-items";
import { IA_CRITERIA } from "@/lib/types";
import type { IaDraftFeedback, IaOutputRow } from "@/lib/types";
import { requireIaScheme, type IaSchemeInfo } from "@/lib/ia/scheme";

const RUBRIC_PATH = path.join(process.cwd(), "specs", "reference", "exploration-rubric-sl-v1.4.txt");

import { MissingFeedbackError } from "@/lib/ia/student-feedback-errors";
import { studentCommentGroups } from "@/lib/ia/student-comments";

export { MissingFeedbackError };

const MATHS_MAX_BY: Record<string, number> = Object.fromEntries(IA_CRITERIA.map((c) => [c.key, c.max]));
const MATHS_NAME_BY: Record<string, string> = Object.fromEntries(IA_CRITERIA.map((c) => [c.key, c.name]));

/** The criterion a math finding speaks to: notation is communication, everything else is use of mathematics. */
function mathCriterion(kind: string): "B" | "E" {
  return kind === "notation" ? "B" : "E";
}

/**
 * What the teacher has in front of her for one criterion, as the prompt sees it:
 * the level as it stands (her override of a checklist item or her comment count),
 * the rubric's words for that level and the next, the evidence, gaps and
 * suggestions, the checklist items in play, her comment, and the math findings.
 */
function criterionBlock(
  fb: IaDraftFeedback,
  rubric: RubricCriterion[],
  key: string,
  s: (t: string) => string,
  NAME_BY: Record<string, string> = MATHS_NAME_BY,
  MAX_BY: Record<string, number> = MATHS_MAX_BY
): string {
  const c = fb.criteria.find((x) => x.criterion === key);
  if (!c) return "";
  const rc = rubric.find((r) => r.criterion === key);
  const itemText = new Map(rc?.bands.flatMap((b) => b.items.map((i) => [i.id, i.text] as const)) ?? []);
  const band = (lvl: number) => rc?.bands.find((b) => b.level === lvl);
  const here = band(c.level);
  const lines: string[] = [];
  lines.push(`### Criterion ${key} — ${NAME_BY[key]}: level ${c.level} / ${MAX_BY[key]}`);
  if (here) lines.push(`Rubric for level ${c.level}: ${here.descriptor}`);
  const list = (label: string, xs: string[]) => {
    const ys = xs.map((x) => s(x)).filter((x) => x.trim());
    if (ys.length) lines.push(`${label}:\n${ys.map((x) => `- ${x}`).join("\n")}`);
  };
  list("Strengths", c.strengths ?? []);
  list("Gaps (what is missing or could be improved — never tie these to a level)", c.gaps ?? []);
  list("Suggested fixes", c.suggestions ?? []);
  const ev = (c.evidence ?? []).filter((e) => e.quote?.trim() && !e.removed);
  if (ev.length)
    lines.push(
      `Evidence in the draft:\n${ev
        .map((e) => `- [${e.kind ?? "evidence"}] ${s(e.location)}: "${s(e.quote)}"${e.why ? ` — ${s(e.why)}` : ""}`)
        .join("\n")}`
    );
  const ck = (c.checklist ?? []).filter((m) => (m.teacherStatus ?? m.status ?? "not_evident") !== "not_evident" || m.comment?.trim());
  if (ck.length)
    lines.push(
      `Rubric checklist items judged true of the draft (the teacher's own status and comment override the AI's):\n${ck
        .map((m) => {
          const status = m.teacherStatus ?? m.status ?? "not_evident";
          return `- ${m.id} (${status}${m.teacherStatus ? ", set by the teacher" : ""}): ${itemText.get(m.id) ?? ""}${
            m.quote?.trim() ? ` — at ${s(m.location ?? "")}: "${s(m.quote)}"` : ""
          }${m.why?.trim() ? ` — ${s(m.why)}` : ""}${m.comment?.trim() ? ` — TEACHER: ${s(m.comment)}` : ""}`;
        })
        .join("\n")}`
    );
  const own = (c.ownHighlights ?? []).filter((h) => h.comment?.trim());
  if (own.length)
    lines.push(
      `TEACHER'S OWN NOTES on places in the draft (must be reflected):\n${own
        .map(
          (h) =>
            `- [${h.kind === "issue" ? "to fix" : "strength"}] ${
              h.quote?.trim() ? `${s(h.location ?? "")}: "${s(h.quote)}"` : `a figure, graph or table on page ${h.page ?? "?"}`
            } — ${s(h.comment)}`
        )
        .join("\n")}`
    );
  if (c.teacherComment?.trim()) lines.push(`TEACHER'S COMMENT on this criterion (must be reflected): ${s(c.teacherComment)}`);
  const findings = (fb.mathCheck?.findings ?? []).filter((f) => !f.dismissed && mathCriterion(f.kind) === key);
  if (findings.length)
    lines.push(
      `Mathematics problems found in the draft that belong to this criterion (student-safe wording — point at the problem, never give the correction):\n${findings
        .map((f) => `- (${f.severity}, ${f.kind}) ${s(f.location)}: "${s(f.quote)}" — ${s(f.studentNote)}`)
        .join("\n")}`
    );
  return lines.join("\n");
}

const COMMON_RULES = `The teacher has already reviewed the draft: the levels are HER decision, as are the checklist statuses and
comments marked TEACHER. Your job is to turn her review into feedback the student can act on. Do not re-judge
the work, do not change or question a level, do not add problems that are not in the material.
Never promise or imply a level: do not say what "the next level" or "a higher band" would take, do not say
that fixing something "would raise" the mark, and do not describe the rubric's higher descriptors. Fixing
everything listed does not guarantee a higher level, and the student must not be led to expect one — the
feedback is about the work, not about the mark it might get. Frame problems as what to fix or improve.
Point the student towards the mathematics that would serve the investigation: wherever the material names a
method or idea from the Mathematics: Applications and Interpretation SL syllabus that suits the data or the
question better than what was used, or that is missing (for example Spearman's rank correlation for a
monotonic but non-linear relationship, checking for outliers before fitting a line, a test of significance,
a different model family, interpreting R² properly), NAME it and say in one sentence why it would help here.
Naming the method is advice the IB allows; carrying it out for the student is not — do not perform it.
Never give the corrected working, the right value, or the fix itself for a mathematics problem — say where
it is and what kind of problem it is, so the student finds and resolves it (IB: the teacher points out
errors but must not correct them, and must not edit the draft).
VOICE: this feedback is the teacher speaking directly to the student, in her own voice. Write in the first person
as her ("I", "my comment", "I'd like you to look again at ..."). Never refer to the teacher in the third person:
never write "your teacher", "your teacher's comment", "the teacher noted", "as your teacher said" or similar.
Anything in the material marked TEACHER is her own point — say it as yours, not as something someone else said.
Be direct and specific; warm but not padded;
no praise sandwiches, no exclamation marks. Judge the mathematics, not the English. Use "you", not "the
student". Write in English. Address the author ONLY as {{NAME}} — never write any other name.`;

/** The same rules for another Diploma subject: no maths syllabus, no maths check. */
function commonRulesFor(subjectLabel: string): string {
  return `The teacher has already reviewed the draft: the levels are HER decision, as are the checklist statuses and
comments marked TEACHER. Your job is to turn her review into feedback the student can act on. Do not re-judge
the work, do not change or question a level, do not add problems that are not in the material.
Never promise or imply a level: do not say what "the next level" or "a higher band" would take, do not say
that fixing something "would raise" the mark, and do not describe the rubric's higher descriptors. Fixing
everything listed does not guarantee a higher level, and the student must not be led to expect one — the
feedback is about the work, not about the mark it might get. Frame problems as what to fix or improve.
Wherever the material names a method, technique or idea from the ${subjectLabel} course that would serve the
investigation better, or that is missing, NAME it and say in one sentence why it would help here. Naming it is
advice the IB allows; carrying it out for the student is not — do not perform it. Never give the corrected
working, the right value, or the fix itself — say where a problem is and what kind of problem it is, so the
student finds and resolves it (IB: the teacher points out errors but must not correct them, and must not edit
the draft).
VOICE: this feedback is the teacher speaking directly to the student, in her own voice. Write in the first person
as her ("I", "my comment", "I'd like you to look again at ..."). Never refer to the teacher in the third person:
never write "your teacher", "your teacher's comment", "the teacher noted", "as your teacher said" or similar.
Anything in the material marked TEACHER is her own point — say it as yours, not as something someone else said.
Be direct and specific; warm but not padded; no praise sandwiches, no exclamation marks. Judge the
${subjectLabel.toLowerCase()}, not the English. Use "you", not "the student". Write in English. Address the author ONLY as
{{NAME}} — never write any other name.`;
}

/** The gaps of the other criteria, so one passage does not repeat what another covers. */
function elsewhereBlock(fb: IaDraftFeedback, key: string, s: (t: string) => string): string {
  const lines = fb.criteria
    .filter((c) => c.criterion !== key)
    .flatMap((c) => (c.gaps ?? []).map((g) => s(g)).filter((g) => g.trim()).map((g) => `- (${c.criterion}) ${g}`));
  return lines.length ? `Problems already covered under OTHER criteria — do not repeat them here:\n${lines.join("\n")}` : "";
}

function buildCriterionPrompt(
  pseudonym: string,
  fb: IaDraftFeedback,
  rubric: RubricCriterion[],
  key: string,
  s: (t: string) => string,
  teacherMarking = "",
  scheme?: IaSchemeInfo
): string {
  const c = fb.criteria.find((x) => x.criterion === key)!;
  if (scheme && !scheme.mathematics) {
    const NAME_BY = Object.fromEntries(scheme.criteria.map((x) => [x.key, x.name]));
    const MAX_BY = Object.fromEntries(scheme.criteria.map((x) => [x.key, x.max]));
    return `You are writing one part of the WRITTEN FEEDBACK a teacher will hand to an IB Diploma ${scheme.subjectLabel}
student about the DRAFT of their Internal Assessment (${scheme.name}). Author pseudonym: ${pseudonym}. This part
covers criterion ${key} (${NAME_BY[key]}) only.

${commonRulesFor(scheme.subjectLabel)}

Write ONE student-facing passage (two to five short paragraphs, plain prose, no bullet points, no headings)
that:
1. States the level as it stands ("Right now this is a ${c.level} out of ${MAX_BY[key]} for ${NAME_BY[key]}") and
   explains in student-friendly language WHY — what the draft does that earns it, in words a student
   understands, not rubric jargon.
2. Then points the student to what is incorrect, missing or could be improved, each with WHERE it is (page
   or section, taken from the material — never invent a location) and WHAT the problem is. Cover every
   issue, every checklist item marked "partly", and everything the teacher wrote. Group related problems.

MATERIAL (the teacher's reviewed feedback for this criterion):

${criterionBlock(fb, rubric, key, s, NAME_BY, MAX_BY)}
${teacherMarkingPromptBlock(s(teacherMarking))}
${elsewhereBlock(fb, key, s)}

Return ONLY strict JSON: { "studentFeedback": "<the passage>" }. No prose, no code fences.`;
  }
  const NAME_BY = MATHS_NAME_BY;
  const MAX_BY = MATHS_MAX_BY;
  return `You are writing one part of the WRITTEN FEEDBACK a teacher will hand to an IB Diploma Mathematics:
Applications and Interpretation SL student about the DRAFT of their Internal Assessment (Mathematical
Exploration). Author pseudonym: ${pseudonym}. This part covers criterion ${key} (${NAME_BY[key]}) only.

${COMMON_RULES}

Write ONE student-facing passage (two to five short paragraphs, plain prose, no bullet points, no headings)
that:
1. States the level as it stands ("Right now this is a ${c.level} out of ${MAX_BY[key]} for ${NAME_BY[key]}") and
   explains in student-friendly language WHY — what the draft does that earns it, in words a student
   understands, not rubric jargon.
2. Then points the student to what is incorrect, missing or could be improved, each with WHERE it is (page
   or section, taken from the material — never invent a location) and WHAT the problem is. Cover every
   issue, every checklist item marked "partly", every mathematics problem listed, and everything the teacher
   wrote. Group related problems.

MATERIAL (the teacher's reviewed feedback for this criterion):

${criterionBlock(fb, rubric, key, s)}
${teacherMarkingPromptBlock(s(teacherMarking))}
${elsewhereBlock(fb, key, s)}

Return ONLY strict JSON: { "studentFeedback": "<the passage>" }. No prose, no code fences.`;
}

function buildOverallPrompt(
  pseudonym: string,
  fb: IaDraftFeedback,
  s: (t: string) => string,
  scheme?: IaSchemeInfo,
  teacherMarking = ""
): string {
  const NAME_BY = scheme && !scheme.mathematics ? Object.fromEntries(scheme.criteria.map((x) => [x.key, x.name])) : MATHS_NAME_BY;
  // The teacher's own words come first among the material: her highlights to fix, her
  // comments, and her own marking of the draft, so the closing paragraph reflects them.
  const lines = fb.criteria.flatMap((c) => [
    ...(c.gaps ?? []).map((g) => `- (${c.criterion} ${NAME_BY[c.criterion]}) ${s(g)}`),
    ...(c.teacherComment?.trim() ? [`- (${c.criterion}, TEACHER) ${s(c.teacherComment)}`] : []),
    ...(c.ownHighlights ?? [])
      .filter((h) => h.kind === "issue" && h.comment?.trim())
      .map((h) => `- (${c.criterion}, TEACHER's note at ${h.box ? `page ${h.page}` : s(h.location || "the draft")}) ${s(h.comment)}`),
  ]);
  const marking = teacherMarkingPromptBlock(s(teacherMarking));
  const math = (fb.mathCheck?.findings ?? []).filter((f) => !f.dismissed && f.severity === "major").map((f) => `- (math, ${s(f.location)}) ${s(f.studentNote)}`);
  if (scheme && !scheme.mathematics) {
    return `You are writing the short CLOSING paragraph of the written feedback a teacher will hand to an IB Diploma
${scheme.subjectLabel} student about the DRAFT of their Internal Assessment. Author pseudonym: ${pseudonym}.

${commonRulesFor(scheme.subjectLabel)}

Write one paragraph (three to five sentences) that names the two or three most important things to work on
across the whole draft, without saying what they would do to the levels or the total.

MATERIAL (every problem the teacher's review lists):
${lines.join("\n")}
${marking}
Return ONLY strict JSON: { "overall": "<the paragraph>" }. No prose, no code fences.`;
  }
  return `You are writing the short CLOSING paragraph of the written feedback a teacher will hand to an IB Diploma
Mathematics: Applications and Interpretation SL student about the DRAFT of their Internal Assessment.
Author pseudonym: ${pseudonym}.

${COMMON_RULES}

Write one paragraph (three to five sentences) that names the two or three most important things to work on
across the whole draft, without saying what they would do to the levels or the total.

MATERIAL (every problem the teacher's review lists):
${lines.join("\n")}
${math.length ? `Major mathematics problems:\n${math.join("\n")}` : ""}
${marking}
Return ONLY strict JSON: { "overall": "<the paragraph>" }. No prose, no code fences.`;
}

/**
 * Writes the per-criterion student feedback for an exploration's latest draft
 * feedback, from the teacher's reviewed state (levels, checklist, comments, math
 * findings), and stores it on that same feedback row. Re-runnable after edits.
 */
export async function generateStudentFeedback(explorationId: number): Promise<IaOutputRow> {
  const exploration = getIaExploration(explorationId);
  if (!exploration) throw new Error(`generateStudentFeedback: exploration ${explorationId} not found`);
  const student = getStudent(exploration.student_id);
  if (!student) throw new Error(`generateStudentFeedback: student not found`);
  // The class's IA: the maths exploration (as always), or another subject's from its guide.
  const scheme = requireIaScheme(student.id);
  const latest = getLatestIaOutput(explorationId, "draft_feedback");
  const fb = latest?.content as IaDraftFeedback | undefined;
  if (!latest || !fb || (fb.criteria?.length ?? 0) === 0) {
    throw new MissingFeedbackError("Generate and review the draft feedback first — the student feedback is written from it.");
  }

  const forbiddenNames = getForbiddenNames(student.class_id);
  // The row was saved from the screen, where {{NAME}} had been turned back into the
  // student's real name; scrubbing turns it into {{NAME}} again before anything is sent.
  const s = (t: string) => scrubOutput(t ?? "", forbiddenNames).text;
  const rubric = parseRubricItems(scheme.mathematics ? fs.readFileSync(RUBRIC_PATH, "utf-8") : (scheme.rubric ?? ""));
  const other = scheme.mathematics ? undefined : scheme;

  // One short call per criterion plus one for the closing paragraph, all at once, on
  // the faster model: this is writing up material that has already been judged, and
  // six short answers in parallel take a fraction of the time of one long one.
  const perCriterion = fb.criteria.map((c) =>
    runClaudeJson<{ studentFeedback?: string }>({
      purpose: `ia-student-feedback-${c.criterion}`,
      forbiddenNames,
      prompt: buildCriterionPrompt(student.pseudonym, fb, rubric, c.criterion, s, exploration.teacher_marking ?? "", other),
      model: "sonnet",
    }).then((r) => [c.criterion, s(String(r.studentFeedback ?? "")).trim()] as const)
  );
  const overall = runClaudeJson<{ overall?: string }>({
    purpose: "ia-student-feedback-overall",
    forbiddenNames,
    prompt: buildOverallPrompt(student.pseudonym, fb, s, other, exploration.teacher_marking ?? ""),
    model: "sonnet",
  }).then((r) => s(String(r.overall ?? "")).trim());
  // At the same time, the margin comments are put in the student's words, repeats folded
  // into one. If that fails the comments stay as they were; "Rewrite the comments for
  // the student" does it again on its own.
  const comments = studentCommentGroups({ fb, scheme, pseudonym: student.pseudonym, forbiddenNames }).catch(() => null);
  const [settledCriteria, settledOverall, groups] = await Promise.all([
    Promise.allSettled(perCriterion),
    Promise.allSettled([overall]),
    comments,
  ]);
  const settled = [...settledCriteria, ...settledOverall];
  const failed = settled.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
  if (failed.length === settled.length) throw new Error((failed[0].reason as Error).message);

  const byKey = new Map<string, string>();
  for (const r of settledCriteria) {
    if (r.status === "fulfilled" && r.value[1]) byKey.set(r.value[0], r.value[1]);
  }
  const overallText = settledOverall[0].status === "fulfilled" ? settledOverall[0].value : "";
  const content: IaDraftFeedback = {
    ...fb,
    criteria: fb.criteria.map((c) => {
      const text = byKey.get(c.criterion);
      return text ? { ...c, studentFeedback: text } : c;
    }),
    ...(overallText ? { toddleComment: overallText } : {}),
    studentFeedbackAt: new Date().toISOString(),
    ...(groups ? { studentMerges: groups, studentMergesAt: new Date().toISOString() } : {}),
  };
  // New wording has not been seen by the teacher: an approval given before it no longer
  // covers it, so the feedback goes back to draft until she approves it again.
  if (latest.status === "approved") updateIaOutputStatus(latest.id, "draft");
  if (failed.length) {
    // The rest is saved; the screen says which part to write again.
    updateIaOutputContent(latest.id, content);
    throw new Error(`${failed.length} of ${settled.length} parts could not be written (${(failed[0].reason as Error).message}). The others are saved — use "Write student feedback again" for the rest.`);
  }
  const updated = updateIaOutputContent(latest.id, content);
  if (!updated) throw new Error("generateStudentFeedback: could not save the student feedback.");
  return updated;
}
