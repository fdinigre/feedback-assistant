import "server-only";

// One step of the pipeline for one paper, exactly as its route runs it, so a class
// run on the server and a button on a page do the same thing.

import { isProject } from "@/lib/assessment/course";
import { getAssessment, getSubmission, hasErrorTags, hasSkillTags, listSubmissionDocuments } from "@/lib/db/queries";
import { classifyErrors } from "@/lib/errors/classify";
import { gradeSubmission } from "@/lib/pipeline/grade";
import { gradeDpSubmission } from "@/lib/pipeline/grade-dp";
import { generateReport } from "@/lib/pipeline/report";
import { generateDpReport } from "@/lib/pipeline/report-dp";
import { setupBlockFor } from "@/lib/pipeline/setup-gate";
import { transcribeSubmission } from "@/lib/pipeline/transcribe";
import { gradeProject } from "@/lib/project/grade";
import { readProject } from "@/lib/project/reading";
import { withPaperJob, type RunStage } from "./registry";

/** Thrown when the assessment's setup is not finished, with the teacher's sentence. */
export class SetupIncompleteError extends Error {}

export async function runStageForPaper(stage: RunStage, submissionId: number): Promise<unknown> {
  const submission = getSubmission(submissionId);
  if (!submission) throw new Error(`Submission ${submissionId} not found.`);
  const assessment = getAssessment(submission.assessment_id);
  if (!assessment) throw new Error(`Assessment ${submission.assessment_id} not found.`);
  // A paper added without a scan carries only the teacher's marks: nothing to read or mark.
  if (
    (stage === "transcribe" || stage === "grade") &&
    !submission.pdf_path &&
    listSubmissionDocuments(submissionId).length === 0
  ) {
    throw new Error("This paper has no scan or file: its marks are the ones you typed in.");
  }
  return withPaperJob(submissionId, assessment.id, stage, async () => {
    if (stage === "transcribe") {
      return isProject(assessment) ? readProject(submissionId) : transcribeSubmission(submissionId);
    }
    if (stage === "grade") {
      const block = setupBlockFor(submissionId);
      if (block) throw new SetupIncompleteError(block.error);
      if (assessment.programme === "DP") return gradeDpSubmission(submissionId);
      return isProject(assessment) ? gradeProject(submissionId) : gradeSubmission(submissionId);
    }
    if (stage === "report") {
      return assessment.programme === "DP" ? generateDpReport(submissionId) : generateReport(submissionId);
    }
    const skillsOnly = hasErrorTags(submissionId) && !hasSkillTags(submissionId);
    return classifyErrors(submissionId, { skillsOnly });
  });
}
