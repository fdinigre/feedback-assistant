import "server-only";

import { isFmTest, isProject, questionsForStudent } from "@/lib/assessment/course";
import { renderAudit } from "@/lib/project/spreadsheet-audit";
import { componentTitle } from "@/lib/project/render";
import { clientPromptBlock } from "@/lib/clients/clients";

import {
  getAssessment,
  getClass,
  getLearningTarget,
  getProjectWork,
  getStudent,
  getSubmission,
  listCriterionLevels,
  listDescriptorChecks,
  listRubricDescriptors,
  listExternalData,
  listGradings,
  listQuestions,
  listStyleExamples,
  listTranscripts,
  upsertReport,
} from "@/lib/db/queries";
import type { DescriptorCheckRow, ReportSections, RubricDescriptorRow } from "@/lib/types";
import { LEVEL_BANDS } from "@/lib/assessment/bands";
import { suggestLevel } from "@/lib/assessment/descriptor-band";
import { getForbiddenNames, scrubOutput } from "@/lib/pipeline/guards";
import { atlCommentRule, atlFocusJsonShape, parseAtlFocus, parseAtlSelfManagement } from "@/lib/atl/report-focus";
import { getAtlTaskFocus } from "@/lib/atl/task-focus";
import type { AtlTaskFocus } from "@/lib/atl/rubric";
import { capSteps, openStepsPromptBlock, readStepAnswers, stepsJsonShape } from "@/lib/report/steps";
import { openStepsBefore } from "@/lib/students/nextSteps";
import { cleanGemPrompt, GEM_PROMPT_JSON_FIELD, practicePromptOn, practicePromptRule } from "@/lib/report/gem-prompt";
import { runClaudeJson } from "@/lib/pipeline/run";
import { renderResolvedTranscript } from "@/lib/pipeline/grade";
import { isHandMark, isTeacherSetLevel } from "@/lib/marks-import/labels";
import { NO_COMMENT_EXAMPLES } from "@/lib/style/examples";
import { nextStepsRule } from "@/lib/report/next-steps";
import { wordingFor } from "@/lib/profiles/marking";
import { focusTargetsPromptBlock } from "@/lib/targets/prompt";
import {
  composeWritingRules,
  reportFieldHints,
  reportStructureBlock,
} from "@/lib/report/instructions";
import { effectiveLevel, effectivePoints } from "@/lib/assessment/ai-default";

export type ReportResult = { submissionId: number; hasDataCorrelation: boolean };

// Fixed interpretation guide for MAP/CAT4 metrics, injected into the prompt
// whenever either source is present so the model reasons about what the
// numbers MEAN (potential vs. attainment) rather than just echoing them.
const EXTERNAL_DATA_INTERPRETATION_GUIDE = `HOW TO READ THE EXTERNAL DATA:
MAP (NWEA):
- "Overall RIT" = scale score on the RIT scale (typically ~200-260 in middle/high school; higher = higher attainment).
- "Achievement Percentile" = national percentile rank (1-99).
- "Percentile Band": Lo (<21), LoAvg (21-40), Avg (41-60), HiAvg (61-80), High (>80).
- "Met Growth" = whether the student met their projected growth target between test windows (No = growing slower
  than projection even if attainment is high).
- Strand columns (Operations and Algebraic Thinking, Number Systems, Geometry, Statistics and Probability) are
  DELTAS: strand RIT minus Overall RIT — positive = relative strength, negative = relative weakness within the
  student's own profile; |delta| >= 5 is worth commenting, smaller is noise.

CAT4 (GL):
- SAS = Standardised Age Score, normed mean 100, SD 15 (59-141 range). >=112 above average; 89-111 average;
  <=88 below average.
- Batteries: Verbal, Non-verbal, Quantitative, Spatial; Mean SAS = overall.
- For mathematics, Quantitative and Spatial are the most predictive.
- Where an EARLIER sitting is listed beside the current CAT4, the current one is the one to interpret. A change
  between sittings of a few points is normal variation; mention the change only when it is clear and moves a
  battery across a band.
- A large gap between CAT4 (potential) and MAP/test performance (attainment) is exactly the kind of insight to
  surface (e.g. high SAS + low test score = underperformance vs potential, not lack of ability).

Interpret using these definitions, compare potential (CAT4) vs attainment (MAP + this assessment), and never
over-read small deltas.`;

export async function generateReport(submissionId: number): Promise<ReportResult> {
  const submission = getSubmission(submissionId);
  if (!submission) throw new Error(`report: submission ${submissionId} not found`);
  if (submission.student_id == null) {
    throw new Error(`report: submission ${submissionId} has no student assigned`);
  }
  const student = getStudent(submission.student_id);
  if (!student) throw new Error(`report: student ${submission.student_id} not found`);

  const assessment = getAssessment(submission.assessment_id);
  if (!assessment) throw new Error(`report: assessment ${submission.assessment_id} not found`);

  const questions = questionsForStudent(listQuestions(assessment.id), student);
  const questionById = new Map(questions.map((q) => [q.id, q] as const));
  const gradings = listGradings(submission.id);
  // A project has no marked questions: its evidence is the criterion levels and the
  // reader's checks, below.
  const project = isProject(assessment);
  const projectWork = project ? getProjectWork(submission.id) : undefined;
  if (gradings.length === 0 && !project) {
    throw new Error(`report: submission ${submissionId} has no gradings — grade first`);
  }
  const levels = listCriterionLevels(submission.id);
  if (project && levels.length === 0) {
    throw new Error(`report: submission ${submissionId} has no criterion levels — grade first`);
  }
  const descriptors = listRubricDescriptors(assessment.id);
  const checkByDescriptorId = new Map(
    listDescriptorChecks(submission.id).map((c) => [c.descriptor_id, c])
  );
  const transcripts = listTranscripts(submission.id);
  const blankByQuestionId = new Map(transcripts.map((t) => [t.question_id, t.content.blank]));
  const transcriptByQuestionId = new Map(transcripts.map((t) => [t.question_id, t.content]));

  const externalRows = listExternalData(student.id);
  // Data Correlation is driven by MAP/CAT4 only — the warning on the roster
  // page ("Data Correlation will be skipped") is scoped to these two sources.
  const correlationRows = externalRows.filter((r) => r.source === "MAP" || r.source === "CAT4");
  const hasExternalData = correlationRows.length > 0;
  // Prior-year grades and ATL are separate reference/trajectory context, not
  // part of the correlation — surfaced in their own labelled block below.
  const referenceRows = externalRows.filter(
    (r) => r.source === "PRIOR_GRADES" || r.source === "ATL"
  );

  const forbiddenNames = getForbiddenNames(student.class_id);

  // Per-question evidence block, tagged with learning target and blank status.
  const perQuestion = project
    ? `${clientPromptBlock(student.id)}${renderProjectEvidence(projectWork)}`
    : gradings
    .map((g) => {
      const q = questionById.get(g.question_id);
      if (!q) return null;
      const lt = q.learning_target_id ? getLearningTarget(q.learning_target_id) : undefined;
      const blank = blankByQuestionId.get(g.question_id) ? " [BLANK — no work shown]" : "";
      // Default to the proposed pass when the teacher hasn't overridden (see ai-default.ts).
      const pts = effectivePoints(g.content);
      // Marked by the teacher by hand: there is no written justification, so the
      // student's own work stands in for it. Papers the app marked are unchanged.
      const handWork = isHandMark(g.content.evidence) ? transcriptByQuestionId.get(g.question_id) : undefined;
      const evidence = isHandMark(g.content.evidence)
        ? `the teacher marked this by hand and wrote no justification. ${
            handWork
              ? `Judge what went well or wrong from the student's work below, consistent with the teacher's mark; never re-mark it.\n${renderResolvedTranscript(handWork)}`
              : "No transcript of the work is on file: say nothing specific about this question beyond its mark."
          }`
        : g.content.evidence;
      return `- Q${q.number} (${pts}/${q.max_points})${lt ? ` [target: ${lt.name}]` : ""}${blank}: ${evidence}`;
    })
    .filter((x): x is string => x !== null)
    .join("\n");

  // A points-only test: the score out of the total stands in for criterion levels.
  const pointsOnly = isFmTest(assessment);
  const cls = assessment.class_id !== null ? getClass(assessment.class_id) : undefined;
  const total = gradings.reduce(
    (sum, g) => sum + effectivePoints(g.content),
    0
  );
  const maxTotal = questions.reduce((sum, q) => sum + q.max_points, 0);

  // Criteria with descriptors are judged on command terms (describe / verify / justify),
  // so the feedback has to talk about those, not only about the mathematics.
  const hasDescriptors = descriptors.length > 0;

  const levelBlock = pointsOnly
    ? `Points-only formative test: ${total} out of ${maxTotal}. There are NO criterion levels for this test.`
    : levels
    .map((l) => {
      // The teacher's final level (when set) is the authoritative grade — lead with it.
      const finalNote = isTeacherSetLevel(l.evidence) && l.level_final != null
        ? `TEACHER-FINAL level ${l.level_final} (set by the teacher; the AI did not judge this criterion)`
        : l.level_final != null
          ? `TEACHER-FINAL level ${l.level_final} (AI suggested ${l.level_proposed}, conservative ${l.level_conservative})`
          : `level ${effectiveLevel(l, assessment)} (AI suggestion; proposed ${l.level_proposed}, conservative ${l.level_conservative} — no teacher override yet)`;
      return `- Criterion ${l.criterion}: ${finalNote}. Evidence: ${l.evidence}${renderDescriptorBreakdown(
        l.criterion,
        descriptors,
        checkByDescriptorId
      )}`;
    })
    .join("\n");

  const externalBlock = hasExternalData
    ? correlationRows
        .map((r) => `${r.source}${r.source === "CAT4" && r.period ? ` (EARLIER sitting, ${r.period})` : ""}: ${JSON.stringify(r.data)}`)
        .join("\n")
    : "(none on file)";

  const referenceBlock =
    referenceRows.length > 0
      ? referenceRows
          .map((r) => `${r.source}${r.period ? ` (${r.period})` : ""}: ${JSON.stringify(r.data)}`)
          .join("\n")
      : "(none on file)";

  const styleComments = listStyleExamples("comment")
    .slice(0, 2)
    .map((s, i) => `Example ${i + 1}:\n${s.content}`)
    .join("\n\n") || NO_COMMENT_EXAMPLES;
  const structure = listStyleExamples("report")[0]?.content ?? "";

  // The next steps still open from this student's earlier reports, to be checked against this paper,
  // and the ATL skill the teacher chose for this task.
  const openSteps = openStepsBefore(student.id, submission.id);
  const atlTaskFocus = getAtlTaskFocus(assessment.id);

  const prompt = buildReportPrompt({
    pseudonym: student.pseudonym,
    assessmentTitle: assessment.title,
    perQuestion,
    levelBlock,
    externalBlock,
    hasExternalData,
    referenceBlock,
    styleComments,
    structure,
    pointsOnly,
    hasDescriptors,
    project,
    courseName: `Grade ${assessment.grade}${cls?.course ? ` ${cls.course}` : ""}`,
    subjectKey: cls?.subject ?? null,
    practicePrompt: practicePromptOn(cls),
    instructionsText: assessment.report_instructions,
    instructionsMode: assessment.report_instructions_mode,
    focusBlock: focusTargetsPromptBlock(student.id, student.pseudonym) + openStepsPromptBlock(openSteps),
    atlFocus: atlTaskFocus,
    hasOpenSteps: openSteps.length > 0,
  });

  const parsed = await runClaudeJson<ReportSections>({
    purpose: "report",
    prompt,
    forbiddenNames,
  });

  const steps = capSteps(scrubArray(parsed.actionableSteps, forbiddenNames));
  const stepAnswers = readStepAnswers(parsed as { stepMeta?: unknown; stepChecks?: unknown }, steps, openSteps, (t) => scrubOutput(t, forbiddenNames).text);
  const atlFocus = parseAtlFocus(parsed.atlFocus, forbiddenNames);

  const sections: ReportSections = {
    dataCorrelation: hasExternalData
      ? scrubText(parsed.dataCorrelation ?? null, forbiddenNames)
      : null, // omit if no external data — never invented
    strengths: scrubArray(parsed.strengths, forbiddenNames),
    areasForImprovement: scrubArray(parsed.areasForImprovement, forbiddenNames),
    actionableSteps: steps,
    stepMeta: stepAnswers.meta,
    stepChecks: stepAnswers.checks,
    feedbackComment: scrubOutput(String(parsed.feedbackComment ?? ""), forbiddenNames).text,
    toddleReport: scrubOutput(String(parsed.toddleReport ?? ""), forbiddenNames).text,
    // Scrubbed first: a name the guard catches becomes {{NAME}}, which the clean then drops.
    gemPrompt: practicePromptOn(cls)
      ? cleanGemPrompt(scrubOutput(String(parsed.gemPrompt ?? ""), forbiddenNames).text)
      : undefined,
    atlFocus,
    atlSelfManagement: parseAtlSelfManagement(parsed.atlSelfManagement, atlFocus, forbiddenNames),
  };

  upsertReport({ submission_id: submission.id, sections, status: "draft" });
  return { submissionId: submission.id, hasDataCorrelation: hasExternalData };
}

/**
 * What stands in for per-question evidence on a project: the files handed in, the
 * Criterion A reader's findings and the spreadsheet audit. The levels' own
 * evidence and descriptor ticks follow in the criterion block as for any task.
 */
function renderProjectEvidence(work: ReturnType<typeof getProjectWork>): string {
  if (!work) return "(the files were not read)";
  const files = work.reading.components.map((c) => `- ${componentTitle(c)}`).join("\n");
  const checks = work.checks;
  const findings =
    checks && checks.mathFindings.length > 0
      ? checks.mathFindings.map((f) => `- [${f.severity}] ${f.where}: ${f.issue}`).join("\n")
      : "- none found";
  return `Files handed in:
${files}

Mathematics check (Criterion A reader, from the student's own inputs — there is no answer key):
${checks?.mathSummary ?? "(not run)"}
Findings:
${findings}

Spreadsheet audit:
${renderAudit(checks?.audit ?? null) || "(not run)"}`;
}

function scrubText(value: string | null, forbidden: string[]): string | null {
  if (value == null) return null;
  return scrubOutput(String(value), forbidden).text;
}
function scrubArray(value: unknown, forbidden: string[]): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((v) => scrubOutput(String(v), forbidden).text);
}


/**
 * What the student met and missed in the criterion's own words, plus the one thing
 * standing between them and the next band. The feedback rule already asks for
 * band-language ("to move into the 7-8 bracket..."); this is what makes that
 * sentence specific instead of invented. Says nothing when the criterion has no
 * descriptors on file.
 */
function renderDescriptorBreakdown(
  criterion: string,
  descriptors: RubricDescriptorRow[],
  checkByDescriptorId: Map<number, DescriptorCheckRow>
): string {
  const mine = descriptors.filter((d) => d.criterion === criterion);
  if (mine.length === 0) return "";

  const isMet = (d: RubricDescriptorRow) => {
    const check = checkByDescriptorId.get(d.id);
    return (check?.met_final ?? check?.met_proposed ?? null) === 1;
  };
  // The official wording first, because that is where the command term lives
  // ("describe", "verify", "justify"); the student-facing line follows it so the
  // feedback can be written in words the student has already been given.
  const wording = (d: RubricDescriptorRow) =>
    d.student_text ? `${d.text} [to the student: ${d.student_text}]` : d.text;

  const suggestion = suggestLevel(mine.map((d) => ({ band: d.band, met: isMet(d) })));
  const met = mine.filter(isMet).map(wording);
  const unmet = mine.filter((d) => !isMet(d)).map(wording);

  // The next band up is where the gap belongs: name only what is missing there.
  const nextBandIndex = suggestion.band ? LEVEL_BANDS.indexOf(suggestion.band) + 1 : 0;
  const nextBand = LEVEL_BANDS[nextBandIndex];
  const missingNext = nextBand
    ? mine.filter((d) => d.band === nextBand && !isMet(d)).map(wording)
    : [];

  return (
    `\n  Descriptors met: ${met.length > 0 ? met.join(" | ") : "(none)"}` +
    `\n  Not met: ${unmet.length > 0 ? unmet.join(" | ") : "(none)"}` +
    (missingNext.length > 0
      ? `\n  Still needed for the ${nextBand} band: ${missingNext.join(" | ")}`
      : "")
  );
}

/**
 * What a points test is for. The Financial Math course has a year-long frame
 * the feedback should point at; any other course gets the plain version.
 */
function pointsTestContext(courseName: string, subjectNoun = "mathematics"): string {
  if (/financ/i.test(courseName)) {
    return `THIS IS A FORMATIVE TEST in a ${courseName} course: the score is points out of a total, for
feedback, not a grade. The student is a financial advisor to a fictional client all year; skills such as the
linear cashflow model (y = mx + b), APR vs APY, compound interest and the GDC finance solver feed their next
client deliverable. Frame areas and next steps as what to secure before that work.`;
  }
  return `THIS IS A FORMATIVE TEST in ${courseName} ${subjectNoun}: the score is points out of a total, for feedback,
not a grade. Frame areas and next steps as what to secure before the next assessment on these skills.`;
}

function buildReportPrompt(args: {
  pseudonym: string;
  assessmentTitle: string;
  perQuestion: string;
  levelBlock: string;
  externalBlock: string;
  hasExternalData: boolean;
  referenceBlock: string;
  styleComments: string;
  structure: string;
  pointsOnly: boolean;
  hasDescriptors: boolean;
  /** A project: files judged on the criteria, with the course's per-criterion feedback rule. */
  project: boolean;
  /** "Grade 12 Financial Math", "Grade 9": what the test is for, in the teacher's words. */
  courseName: string;
  /** The teacher's own instructions for this assessment, and whether they add to or replace the standard rules. */
  instructionsText: string | null;
  instructionsMode: "add" | "replace";
  /** The student's prior-knowledge focus targets, or "" when there are none. */
  focusBlock: string;
  /** The ATL skill this task foregrounds, when the teacher chose one. */
  atlFocus?: AtlTaskFocus | null;
  /** Whether earlier next steps are open and listed in focusBlock, to be checked. */
  hasOpenSteps?: boolean;
  /** The class's subject; unset = mathematics, worded as always. */
  subjectKey?: string | null;
  /** Whether the class wants the "Ask AI for practice" prompt (rule 7 and its JSON field). */
  practicePrompt?: boolean;
}): string {
  const w = wordingFor(args.subjectKey);
  const {
    focusBlock,
    pseudonym,
    assessmentTitle,
    perQuestion,
    levelBlock,
    externalBlock,
    hasExternalData,
    referenceBlock,
    styleComments,
    structure,
    pointsOnly,
    hasDescriptors,
    project,
    courseName,
    instructionsText,
    instructionsMode,
  } = args;
  // How the student introduces themselves to their maths gem.
  const gemStudentLabel = /financ/i.test(courseName)
    ? `a ${courseName} student`
    : `a ${courseName} MYP ${w.short} student`;
  const instructions = { text: instructionsText, mode: instructionsMode };
  const fieldHints = reportFieldHints(instructions);
  const standardRules = `WRITING RULES:
1. Data Correlation: ${
    hasExternalData
      ? "cross-reference this assessment's performance with the MAP percentile/deltas and CAT4 SAS above, using the interpretation guide to explain what the numbers mean (potential vs. attainment), not just restate them. Be specific and honest."
      : "there is NO external data on file — return null for dataCorrelation. Do NOT invent MAP/CAT4 numbers."
  }
STYLE (applies to every section) — write for the STUDENT, in flowing prose, second person ("you"), and keep it
DIGESTIBLE: do NOT cite question numbers/labels ("Q3(b)") and do NOT quote point tallies ("4/6") or dump raw
values; refer to the SKILL/topic by name and keep only the substance (what was done well or went wrong, and what to
do about it). CONSOLIDATE related points — at most ~4-5 strengths and ~5-6 areas, the most important patterns,
not one per question. Short and clear beats exhaustive.
2. Strengths: a few skills the student handled well, describing the correct habit they showed. No question
   numbers, no scores.
3. Areas for Improvement: name each specific error PATTERN and the skill it belongs to; be honest about blank
   work and pacing, but as a pattern, not a question-by-question list. No question numbers, no scores.
4. ${nextStepsRule("MYP")}
${
    hasDescriptors
      ? `4b. COMMAND TERMS — for every criterion whose block above lists descriptors, the feedback must be about the
   command terms, not only the mathematics. Each descriptor is written around one: describe, verify, justify,
   prove, predict, state, select, apply, solve, use, write down. For each descriptor NOT met, name its command
   term explicitly, say what that term asks for (e.g. "verify" means showing the rule holds for a case you
   worked out independently, not re-substituting into it; "justify" means saying WHY it holds), and say what
   doing it would have looked like in THIS task. Say the same for the terms the student did handle well, so they
   can tell the two apart. Add one or two Actionable Steps naming the command terms to practise in the next tasks
   of that criterion — these carry across tasks, which is the point of teaching them. Each starts with the kind of
   task it belongs to and explains the term in plain words, as rule 4 says.
`
      : ""
  }
5. Feedback Comment: ${
    project
      ? `FEEDBACK FOR A PROJECT — criterion-specific: one short paragraph PER CRITERION assessed,
   in criterion order, each starting "Criterion X (level N):" and then 1-2 sentences that (a) name what the work
   does at its current level and (b) say what would reach the NEXT level — taken from "Still needed for the <band>
   band" where the criterion block lists it, in plain student language. Keep it tied to this student's own work:
   where the task gives them their own context (a client, a case, a dataset), refer to it as the work does (a
   fictional client's name may be used), and refer to the documents by what they are ("your memo", "your
   spreadsheet", "your report"), never as "Document 2". Where the teacher's report instructions set a different
   feedback rule, follow hers. Address the student as {{NAME}} and use "you". About 40-60 words per criterion.`
      : `a SINGLE paragraph of roughly 70-90 words addressing the student as {{NAME}} using "you".
   Structure: a specific strength with evidence -> the specific errors that limited the score -> one actionable next
   step ${
     pointsOnly
       ? "tied to the skill the next unit deliverable needs (never mention levels or bands)"
       : 'tied to level-band language (e.g. "to move into the Level 7-8 bracket...")'
   }. Encouraging without inflating.`
  }
   Where the criterion block above lists "Still needed for the <band> band", that IS the next step — say it in
   plain student language, not rubric wording ("show that your rule still works for a figure you have not drawn",
   not "verify the validity of these general rules").
   TEACHER'S RULE — the comment must be SELF-CONTAINED: it must explicitly mention at least one strength and at
   least one concrete, directly actionable step drawn from your own Strengths / Actionable Steps sections above
   (something concrete the student can do, not vague advice and never a made-up technique name). A comment that
   identifies problems without telling
   the student what to DO about them is unacceptable.
${atlCommentRule(args.atlFocus)}
   Match the VOICE of these real teacher examples (do not copy their content, and use {{NAME}} instead of any name):
${styleComments}
6. Toddle Report (longer student-facing comment): a friendly, plain-language version the student reads on
   Toddle. Write it as ONE string with line breaks in EXACTLY this shape (keep the headings verbatim):
     A warm 1-2 sentence introduction addressed to {{NAME}} (use "you"), naming the assessment topic and the
     overall gist without any score.
     (blank line)
     What went well:
     - 2-4 short bullets drawn from Strengths, rewritten in easy student language (no jargon, no technique names
       the student wouldn't know, no question numbers, no scores).
     (blank line)
     What to work on:
     - 2-4 short bullets drawn from Areas for Improvement, phrased kindly and concretely.
     (blank line)
     Your next steps:
     - 2-4 short bullets drawn from Actionable Steps, each a clear thing the student can do in their next
       assessments; keep a step's "In investigation tasks (Criterion B):" opening where it has one.
   Keep every bullet to one simple sentence a student would easily understand. Encouraging and specific.
`;
  const writingRules = composeWritingRules({
    standardRules,
    instructions,
    fixed: {
      dataCorrelation: hasExternalData
        ? "cross-reference this assessment's performance with the MAP percentile/deltas and CAT4 SAS above, using the interpretation guide (potential vs. attainment), if the teacher's instructions ask for a data correlation. Be specific and honest."
        : "there is NO external data on file — return null for dataCorrelation. Do NOT invent MAP/CAT4 numbers.",
      atl: `${atlCommentRule(args.atlFocus)}\nVOICE EXAMPLES — match this voice unless the teacher's instructions say otherwise (use {{NAME}} instead of any name, do not copy their content):\n${styleComments}`,
    },
  });
  return `Write a full analytical report for student ${pseudonym} on the assessment "${assessmentTitle}".
Everything must be grounded in the graded evidence below. Do NOT invent facts, scores, or data.

CRITICAL — PRIVACY: Never write the student's real name. In the feedbackComment, address the student using the
literal token {{NAME}} (the tool re-injects the real name locally). Use "you" throughout the comment.

${reportStructureBlock(structure, instructions)}${project ? "THE WORK AND THE CHECKS RUN ON IT" : "PER-QUESTION GRADING EVIDENCE"}:
${perQuestion}

${pointsOnly ? "SCORE" : "CRITERION LEVELS"}:
${levelBlock}
${
    pointsOnly
      ? `
${pointsTestContext(courseName, w.noun)}
`
      : ""
  }
EXTERNAL DATA (MAP percentile/strand deltas, CAT4 SAS) for ${pseudonym}:
${externalBlock}
${hasExternalData ? `\n${EXTERNAL_DATA_INTERPRETATION_GUIDE}\n` : ""}
Reference data (previous year grades and ATL) for ${pseudonym}:
${referenceBlock}
This reference block is trajectory context only (e.g. compare the current criterion A level with last year's
criterion grade, or note an ATL pattern relevant to the areas for improvement / actionable steps). It is NOT part
of the Data Correlation section. If it says "(none on file)", do not invent prior grades or ATL values.
${focusBlock}
${writingRules}
${args.practicePrompt === false ? "" : `${practicePromptRule(gemStudentLabel, w.mathematics)}\n`}
Return ONLY strict JSON, exactly this shape:
{
  "dataCorrelation": <string or null>,
  "strengths": [ "<string>" ],
  "areasForImprovement": [ "<string>" ],
  "actionableSteps": [ "<string>" ],
  ${stepsJsonShape(!!args.hasOpenSteps)}
  "feedbackComment": "${fieldHints.feedbackComment}",
  "toddleReport": "${fieldHints.toddleReport}",
  ${args.practicePrompt === false ? "" : `${GEM_PROMPT_JSON_FIELD}\n  `}${atlFocusJsonShape()}
}
No prose, no code fences.`;
}
