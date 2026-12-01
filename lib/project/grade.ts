import "server-only";

import {
  getAssessment,
  getProjectWork,
  getRubric,
  getStudent,
  getSubmission,
  listCriterionLevels,
  listRubricDescriptors,
  listSubmissionDocuments,
  listTaskDocuments,
  getApplicableMarkingInstructions,
  setProjectChecks,
  updateSubmission,
  upsertCriterionLevel,
} from "@/lib/db/queries";
import type { Criterion, ProjectChecks, ProjectMathFinding, ProjectReading, RubricDescriptorRow, SpreadsheetAudit } from "@/lib/types";
import { getForbiddenNames, scrubOutput } from "@/lib/pipeline/guards";
import { runClaudeJson } from "@/lib/pipeline/run";
import { descriptorKey, recordDescriptorChecks, type DescriptorJudgment } from "@/lib/marking/descriptor-checks";
import { taskDocumentsForGrading } from "@/lib/assessment/task-documents";
import { resolveStoredPath } from "@/lib/assessment/file-paths";
import { isProject } from "@/lib/assessment/course";
import { auditSpreadsheets, renderAudit } from "./spreadsheet-audit";
import { renderReading, writtenText } from "./render";
import { clientPromptBlock } from "@/lib/clients/clients";
import { subjectKeyOf } from "@/lib/profiles/assessment-subject";
import { wordingFor } from "@/lib/profiles/marking";
import { criterionNames } from "@/lib/profiles/subjects";

export type ProjectGradeResult = {
  submissionId: number;
  criteria: { criterion: string; proposed: number; conservative: number }[];
};

type LevelResponse = {
  level: number;
  conservativeLevel: number;
  evidence: string;
  descriptors?: DescriptorJudgment[];
  bestFitArgument?: string;
  mathFindings?: ProjectMathFinding[];
  mathSummary?: string;
};

/**
 * Grades a project: one call per criterion, each against that criterion's band
 * descriptors and the whole of the work as read. No points pass and no answer
 * key — Criterion A is a reading of the student's mathematics from their own
 * inputs, with the spreadsheet audit's findings beside it. The teacher's final
 * levels and ticks are kept, as a re-grade of a test keeps them.
 */
export async function gradeProject(submissionId: number): Promise<ProjectGradeResult> {
  const submission = getSubmission(submissionId);
  if (!submission) throw new Error(`grade: submission ${submissionId} not found`);
  if (submission.status === "absent") throw new Error(`grade: submission ${submissionId} is absent`);
  if (submission.student_id == null) throw new Error(`grade: submission ${submissionId} has no student assigned`);
  const student = getStudent(submission.student_id);
  if (!student) throw new Error(`grade: student ${submission.student_id} not found`);
  const assessment = getAssessment(submission.assessment_id);
  if (!assessment) throw new Error(`grade: assessment ${submission.assessment_id} not found`);
  if (!isProject(assessment)) throw new Error(`grade: assessment ${assessment.id} is not a project`);
  const work = getProjectWork(submission.id);
  if (!work) throw new Error("The files haven't been read yet — run \"Read the files\" first.");
  if (assessment.criteria.length === 0) throw new Error("This project assesses no criteria yet — choose them in Setup.");

  const forbiddenNames = getForbiddenNames(student.class_id);
  const taskDocuments = taskDocumentsForGrading(assessment.id);
  const markingNotes = getApplicableMarkingInstructions(assessment.id)
    .map((m) => `- ${m.text}`)
    .join("\n");
  const workText = renderReading(work.reading);
  const priorFinal = new Map(listCriterionLevels(submission.id).map((l) => [l.criterion, l.level_final]));

  // The mechanical checks first: they are evidence for Criterion A and for the teacher.
  // The spreadsheet formula check is evidence for mathematics' Criterion A only.
  const maths = wordingFor(subjectKeyOf(assessment)).mathematics;
  const audit = maths && assessment.criteria.includes("A") ? await runAudit(submission.id, assessment.id, work.reading) : null;
  const checks: ProjectChecks = { audit, mathFindings: [], mathSummary: null };
  setProjectChecks(submission.id, checks);

  const out: ProjectGradeResult["criteria"] = [];
  for (const criterion of assessment.criteria) {
    const descriptors = listRubricDescriptors(assessment.id, criterion);
    const rubric = getRubric(assessment.id, criterion);
    const response = await runClaudeJson<LevelResponse>({
      purpose: `project-level-${criterion}`,
      forbiddenNames,
      prompt: buildProjectLevelPrompt({
        pseudonym: student.pseudonym,
        criterion,
        descriptors,
        rubricNotes: rubric?.content ?? null,
        taskDocuments,
        markingNotes,
        workText,
        readingNotes: work.reading.notes,
        audit,
        clientBlock: clientPromptBlock(student.id),
        subjectKey: subjectKeyOf(assessment),
      }),
    });
    if (descriptors.length > 0) {
      recordDescriptorChecks(submission.id, descriptors, response.descriptors, forbiddenNames);
    }
    const proposed = clampLevel(response.level);
    const conservative = clampLevel(Math.min(response.conservativeLevel ?? response.level, response.level));
    const bestFit = response.bestFitArgument?.trim();
    upsertCriterionLevel({
      submission_id: submission.id,
      criterion,
      level_proposed: proposed,
      level_conservative: conservative,
      level_final: priorFinal.get(criterion) ?? null,
      evidence: scrubOutput(
        bestFit ? `${response.evidence ?? ""}\n\nBest fit: ${bestFit}` : (response.evidence ?? ""),
        forbiddenNames
      ).text,
    });
    out.push({ criterion, proposed, conservative });

    if (criterion === "A") {
      checks.mathFindings = (Array.isArray(response.mathFindings) ? response.mathFindings : [])
        .filter((f) => f && typeof f.issue === "string")
        .map((f) => ({
          where: scrubOutput(String(f.where ?? ""), forbiddenNames).text,
          issue: scrubOutput(String(f.issue), forbiddenNames).text,
          severity: f.severity === "major" ? "major" : "minor",
        }));
      checks.mathSummary = response.mathSummary ? scrubOutput(String(response.mathSummary), forbiddenNames).text : null;
      setProjectChecks(submission.id, checks);
    }
  }

  updateSubmission(submission.id, { status: "graded" });
  return { submissionId: submission.id, criteria: out };
}

async function runAudit(submissionId: number, assessmentId: number, reading: ProjectReading): Promise<SpreadsheetAudit> {
  const studentFiles = listSubmissionDocuments(submissionId)
    .filter((d) => d.kind === "sheet")
    .map((d) => resolveStoredPath(d.file_path))
    .filter((p): p is string => p !== null);
  const template =
    listTaskDocuments(assessmentId).find((d) => d.kind === "template" && /\.(xlsx|xlsm)$/i.test(d.file_path ?? "")) ?? null;
  return auditSpreadsheets({
    studentFiles,
    templateFile: template ? resolveStoredPath(template.file_path) : null,
    writtenText: writtenText(reading),
  });
}

// ---------------------------------------------------------------------------
// The prompt
// ---------------------------------------------------------------------------

const CRITERION_NAMES: Record<string, string> = {
  A: "Knowing and understanding",
  B: "Investigating patterns",
  C: "Communicating",
  D: "Applying mathematics in real-life contexts",
};

/**
 * What each criterion means in ANY project, in general terms only. Everything
 * specific to a task — which mathematics, what kind of audience, what context
 * the work must fit — comes from the teacher's rubric, its descriptors, the task
 * documents and her notes for the criterion, which differ from project to
 * project. Nothing here may name a unit's topic.
 */
const CRITERION_GUIDANCE: Record<string, string> = {
  A: `WHAT CRITERION A MEANS IN A PROJECT: whether the mathematics is correct, complete and the right
mathematics for the situation, wherever it appears in the deliverable (written documents, spreadsheets,
tables, figures). Which mathematics the task requires is set by the rubric and the task documents above.
THERE IS NO ANSWER KEY. Each student works with their own context, inputs and numbers, so the work is
checked against ITSELF and against the task's method requirements:
- Recompute the key results from the inputs the student states, and say where the student's figure and
  your recomputation disagree, and by how much.
- Check the method fits the situation as the task documents and rubric require it.
- Check the documents agree with each other: a number quoted in one document must be the number the
  others show. Where there is a SPREADSHEET AUDIT below, it did the mechanical part (live formulas,
  hard-coded cells, numbers traced to cells) — treat its findings as evidence, and read a "differs from
  the Teacher Key" line as a formula to check, not as a mistake.
- Unless the task documents say otherwise, the method or tool the student chose does not affect the
  level; correctness does.
Also return "mathFindings": every slip you found, each with "where" (document, page/paragraph/cell),
"issue" (what is wrong and what the student's own inputs give instead) and "severity" ("major" changes
a conclusion, a recommendation or a key result; "minor" does not), and "mathSummary": one short
paragraph on the mathematics as a whole, for the teacher. An empty list means you recomputed and found
nothing wrong — say so in mathSummary.`,
  B: `WHAT CRITERION B MEANS IN A PROJECT: investigating patterns — whether the student finds a pattern or
relationship, describes it accurately and specifically, explains or justifies it (WHY it holds, not only
THAT it holds), and uses it as the task asks (a rule, a prediction, a recommendation). Which part of the
deliverable carries the investigation is set by the task documents; judge it wherever that work is done.
Correct arithmetic is Criterion A's business, not B's.`,
  C: `WHAT CRITERION C MEANS IN A PROJECT: communicating — whether the work is clear, organised and suited to
the audience and format the task sets (a client, a general reader, a teacher; a memo, a report, a slide
deck — the task documents say which). Look at language, the structure the task requires, how results are
explained, and whether figures and tables are titled, labelled and keyed so the reader can use them —
use the [figure: …] descriptions for that. A page marked as an export fragment is not the student's
doing: never hold it against them.`,
  D: `WHAT CRITERION D MEANS IN A PROJECT: applying mathematics in a real-life context — whether the
mathematics is chosen for and fitted to the situation the task sets, whether the results are interpreted
back in that context, and whether the conclusions and choices are justified by it rather than by generic
reasoning. Where the task gives each student their own context (a case, a client, a dataset), check the
work is built on THAT context: would it still hold, unchanged, for someone else's?`,
};

/** The reminder that the frame above is general and the teacher's documents are specific. */
const RUBRIC_DECIDES = `THE FRAME ABOVE IS GENERAL. What this criterion means for THIS task — the mathematics, the audience,
the context, what to look for and where — is in the rubric, its descriptors, the task documents and the
teacher's notes below. Where they are more specific, follow them.`;

const PROJECT_EVIDENCE_STYLE = `HOW TO WRITE EVIDENCE — read by the teacher, so short and locatable:
- Cite WHERE in the work: "Document 2, page 3", "Document 1, ¶ 14", "Document 3, sheet Cashflow, E14".
  Never cite anything else (there are no step or question numbers).
- Say what the work ACHIEVED there, in one clause; quote the student's words only where the wording
  itself is the evidence (a stated reason, a recommendation). Do not restate their numbers or tables.
- Never compare the work to the exemplar in the evidence; the exemplar shows a standard, not a route.
- Do not append caveats about slips that do not change the judgement.`;

function renderDescriptorBlock(descriptors: RubricDescriptorRow[]): string {
  return descriptors
    .map(
      (d) =>
        `[${d.band}] ${descriptorKey(d)}${d.strand ? ` (strand ${d.strand})` : ""} ${d.text}` +
        (d.student_text ? `\n        as the student was told: ${d.student_text}` : "")
    )
    .join("\n");
}

export function buildProjectLevelPrompt(args: {
  pseudonym: string;
  criterion: Criterion;
  descriptors: RubricDescriptorRow[];
  rubricNotes: string | null;
  taskDocuments: string;
  markingNotes: string;
  workText: string;
  readingNotes: string[];
  audit: SpreadsheetAudit | null;
  /** The student's year-long client, when one is on file (lib/clients). */
  clientBlock?: string;
  /** The class's subject; null is mathematics, whose frame and names the prompt always used. */
  subjectKey?: string | null;
}): string {
  const { pseudonym, criterion, descriptors, rubricNotes, taskDocuments, markingNotes, workText, readingNotes, audit, clientBlock = "" } = args;
  const maths = wordingFor(args.subjectKey).mathematics;
  const criterionName = maths ? CRITERION_NAMES[criterion] : criterionNames(args.subjectKey)[criterion];
  const guidance = maths
    ? CRITERION_GUIDANCE[criterion]
    : `WHAT CRITERION ${criterion} MEANS IN A PROJECT: ${criterionName}, as this subject's rubric and the task
documents describe it, wherever it shows in the deliverable (written documents, spreadsheets, tables, figures).`;
  const hasDescriptors = descriptors.length > 0;
  const auditBlock =
    criterion === "A" && maths
      ? `\nSPREADSHEET AUDIT (mechanical checks the app ran; no AI):\n${renderAudit(audit) || "- No spreadsheet audit could be run."}\n`
      : "";
  return `Propose the MYP Criterion ${criterion} (${criterionName}) level (0-8) for student ${pseudonym}'s
project, based ONLY on cited evidence from the work below. The work is a deliverable handed in as files
and read exactly as typed; every criterion is assessed across the whole deliverable, not per file.

${guidance}

${maths ? RUBRIC_DECIDES : RUBRIC_DECIDES.replace("the mathematics, the audience", "the content, the audience")}

${
    rubricNotes && rubricNotes.trim() !== ""
      ? hasDescriptors
        ? `TEACHER'S RUBRIC NOTES — Criterion ${criterion} (background. Where these and the band descriptors below disagree, the DESCRIPTORS decide):\n${rubricNotes}\n`
        : `TASK-SPECIFIC RUBRIC — Criterion ${criterion}:\n${rubricNotes}\n`
      : hasDescriptors
        ? `The band descriptors below are the rubric for Criterion ${criterion}.\n`
        : `No band descriptors are on file for Criterion ${criterion}: judge it from the task documents' rubric for this criterion.\n`
  }${markingNotes ? `\nTEACHER'S MARKING NOTES (apply these; they override the defaults where they conflict):\n${markingNotes}\n` : ""}
${taskDocuments ? `${taskDocuments}\n` : ""}${clientBlock ? `\n${clientBlock}` : ""}
THE STUDENT'S WORK, file by file, exactly as handed in (names taken out; [figure: …] lines describe what
a chart or picture shows; a page marked as an export fragment carries nothing of the student's):
${readingNotes.length > 0 ? `Reader's notes: ${readingNotes.join(" ")}\n` : ""}
${workText}
${auditBlock}
${
    hasDescriptors
      ? `DESCRIPTORS TO JUDGE — decide each one SEPARATELY, against the work above:
${renderDescriptorBlock(descriptors)}

For every descriptor listed, return one object reusing its key EXACTLY as given (d12, d13, ...),
in the same order. Never invent a key, never merge two descriptors, never split one. "met" is true
only if the work actually shows it; "evidence" cites where in the work it shows, or says plainly what
is missing.

HOW THE LEVEL FOLLOWS (the teacher's rule — a band covers two levels):
- Every statement of a band met -> the UPPER level of that band (all of 5-6 met -> 6).
- Half or more of them met -> the LOWER level (two of the three 5-6 statements -> 5).
- A band only partly met, but statements met in a HIGHER band, MAY balance out to that band's
  upper level — or may not. That is a judgement, so make it and argue it.
Return "bestFitArgument": name the two levels you were choosing between and say, in one or two
sentences, why the work fits the one you chose. The teacher sets the final level; this argument is
what she reads to agree or disagree.
`
      : ""
  }
${PROJECT_EVIDENCE_STYLE}

Give a "level" (your best judgment) and a "conservativeLevel" (a skeptical second read that only stays the same or goes LOWER). Cite evidence for the level in "evidence".

Return ONLY strict JSON, exactly:
{ ${hasDescriptors ? `"descriptors": [ { "key": "<d12>", "met": <true|false>, "evidence": "<string citing where in the work>" } ],\n  ` : ""}"level": <0-8>, "conservativeLevel": <0-8, <= level>,${
    hasDescriptors ? `\n  "bestFitArgument": "<string>",` : ""
  }
  "evidence": "<string citing where in the work>"${
    criterion === "A" && maths
      ? `,\n  "mathFindings": [ { "where": "<string>", "issue": "<string>", "severity": "<major|minor>" } ],\n  "mathSummary": "<string>"`
      : ""
  } }
No prose, no code fences.`;
}

function clampLevel(n: number): number {
  if (Number.isNaN(n)) return 0;
  return Math.round(Math.max(0, Math.min(8, n)));
}
