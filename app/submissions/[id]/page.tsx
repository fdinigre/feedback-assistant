import Link from "next/link";
import {
  getApplicableMarkingInstructions,
  getAssessment,
  getDpResult,
  getProjectWork,
  getReport,
  getSubmission,
  listCriterionLevels,
  listDescriptorChecks,
  listRubricDescriptors,
  listGradings,
  listQuestions,
  listTranscripts,
  getStudentShown,
  getPaperAnnotations,
} from "@/lib/db/queries";
import { computeSubmissionNav } from "@/lib/submissions/nav";
import { isProject, questionsForStudent } from "@/lib/assessment/course";
import { getSubmissionVersion, getVersions } from "@/lib/assessment/versions";
import { PaperVersionSelect } from "@/app/assessments/[id]/submissions/_components/PaperVersion";
import { listWaitingDifferencesForSubmission } from "@/lib/marks-import/pending";
import { listDpGradings } from "@/lib/submissions/dp-grading";
import { warningsWithoutMissingNameMask } from "@/lib/intake/batch";
import { warningsForCurrentQuestions } from "@/lib/intake/question-warnings";
import { ReviewClient } from "./_components/ReviewClient";
import { DpReviewClient } from "./_components/DpReviewClient";
import { ProjectReviewClient } from "./_components/ProjectReviewClient";
import { submissionFileTabs } from "@/lib/intake/file-tabs";
import { MarkingNotes } from "./_components/MarkingNotes";
import { AnnotatedPaperPanel } from "./_components/AnnotatedPaperPanel";
import { annotateBlock } from "@/lib/pipeline/annotate";
import { summaryView } from "@/lib/annotate/summary";
import { strandRowsFor } from "@/lib/annotate/summary-data";

export const dynamic = "force-dynamic";

export default async function SubmissionReviewPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const submissionId = Number(id);
  const submission = getSubmission(submissionId);

  if (!submission) {
    return (
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Submission not found</h1>
        <p className="mt-2 text-slate-600">No submission exists with id {id}.</p>
      </div>
    );
  }

  const assessment = getAssessment(submission.assessment_id);
  if (!assessment) {
    return (
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Assessment not found</h1>
        <p className="mt-2 text-slate-600">
          This submission references an assessment that no longer exists.
        </p>
      </div>
    );
  }

  if (submission.status === "absent") {
    return (
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{assessment.title}</h1>
        <div className="mt-4 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-8 text-center text-slate-600">
          This student is marked <span className="font-semibold">absent</span> and is excluded
          from batch outputs (report, Toddle comment, spreadsheet row, cover summary).{" "}
          <Link
            href={`/assessments/${assessment.id}/submissions#absent`}
            className="font-medium text-blue-700 underline"
          >
            Undo it on the submissions page
          </Link>
          .
        </div>
      </div>
    );
  }

  // Drop the upload-time "no name mask configured" warning once the assessment
  // has a mask: saving one re-masks the already-uploaded scans, so the stored
  // warning no longer describes the pages that get sent to the AI.
  // Warnings about a question since removed from the setup are not shown either.
  const reviewed = (() => {
    const kept = warningsForCurrentQuestions(
      assessment.name_masks.length > 0
        ? warningsWithoutMissingNameMask(submission.warnings)
        : submission.warnings,
      listQuestions(assessment.id).map((q) => q.number)
    );
    return { ...submission, warnings: kept.length > 0 ? kept : null };
  })();

  const student = submission.student_id ? (getStudentShown(submission.student_id) ?? null) : null;
  // A modified student sits the modified variant of the paper.
  const questions = questionsForStudent(listQuestions(assessment.id), student);
  const transcripts = listTranscripts(submission.id);
  const report = getReport(submission.id) ?? null;
  const nav = computeSubmissionNav(assessment.id, submission.id);
  const markingNotes = getApplicableMarkingInstructions(assessment.id);

  // Marks on the teacher's uploaded sheet that the app disagrees with, still to decide.
  const sheetDifferences = listWaitingDifferencesForSubmission(assessment.id, submission.id);

  // Everything the student handed in, one tab per file (a plain scan has just one).
  const fileTabs = await submissionFileTabs(reviewed);

  if (assessment.programme === "DP") {
    const dpGradings = listDpGradings(submission.id);
    const dpResult = getDpResult(submission.id) ?? null;

    return (
      <div className="space-y-4">
        <MarkingNotes
          assessmentId={assessment.id}
          programme={assessment.programme}
          applicable={markingNotes}
        />
        <DpReviewClient
          submission={reviewed}
          assessment={assessment}
          student={student}
          questions={questions}
          transcripts={transcripts}
          dpGradings={dpGradings}
          dpResult={dpResult}
          sheetDifferences={sheetDifferences}
          report={report}
          nav={nav}
                    fileTabs={fileTabs}
        />
      </div>
    );
  }

  const gradings = listGradings(submission.id);
  const criterionLevels = listCriterionLevels(submission.id);
  const rubricDescriptors = listRubricDescriptors(assessment.id);
  const descriptorChecks = listDescriptorChecks(submission.id);

  // A project: no questions and no transcript, so a page of its own.
  if (isProject(assessment)) {
    return (
      <div className="space-y-4">
        <MarkingNotes assessmentId={assessment.id} programme={assessment.programme} applicable={markingNotes} />
        <ProjectReviewClient
          submission={reviewed}
          assessment={assessment}
          student={student}
          work={getProjectWork(submission.id) ?? null}
          criterionLevels={criterionLevels}
          rubricDescriptors={rubricDescriptors}
          descriptorChecks={descriptorChecks}
          report={report}
          nav={nav}
          fileTabs={fileTabs}
        />
      </div>
    );
  }

  const savedAnnotations = getPaperAnnotations(submission.id);
  // A test printed in versions: which one this paper is, and so which key marks it.
  const versionLabels = getVersions(assessment.id).map((v) => v.label);
  return (
    <div className="space-y-4">
      <MarkingNotes
        assessmentId={assessment.id}
        programme={assessment.programme}
        applicable={markingNotes}
      />
      {versionLabels.length > 0 && (
        <div className="rounded-md border border-slate-200 bg-white px-4 py-2">
          <PaperVersionSelect
            submissionId={submission.id}
            labels={versionLabels}
            current={getSubmissionVersion(submission.id)}
          />
          <p className="text-xs text-slate-500">
            Marked against this version&rsquo;s key. If you change it after marking, mark the paper again.
          </p>
        </div>
      )}
      <ReviewClient
      submission={reviewed}
      assessment={assessment}
      student={student}
      questions={questions}
      transcripts={transcripts}
      gradings={gradings}
      criterionLevels={criterionLevels}
      rubricDescriptors={rubricDescriptors}
      descriptorChecks={descriptorChecks}
      sheetDifferences={sheetDifferences}
      report={report}
      nav={nav}
            fileTabs={fileTabs}
      />
      <AnnotatedPaperPanel
        submissionId={submission.id}
        pageCount={submission.page_count ?? 0}
        initial={savedAnnotations?.annotations ?? null}
        initialSummary={
          savedAnnotations?.summary ? summaryView(strandRowsFor(assessment.id, submission.id), savedAnnotations.summary) : null
        }
        blocked={annotateBlock(assessment, submission)}
      />
    </div>
  );
}
