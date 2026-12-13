import { getQuestionDataFootprint, listLearningTargets, listQuestions, listSubmissions } from "@/lib/db/queries";
import { NewTargetsReview } from "./NewTargetsReview";
import { computeCompleteness } from "@/lib/assessment/completeness";
import { buildSetupChecklist } from "@/lib/assessment/setup-checklist";
import { SetupChecklistList } from "./SetupChecklistList";
import { isParseApproved } from "@/lib/assessment/dp-paths";
import type { AssessmentRow } from "@/lib/types";
import { NameMaskEditor } from "./NameMaskEditor";
import { NoNameMaskToggle } from "./NoNameMaskToggle";
import { ReportInstructions } from "./ReportInstructions";
import { AtlFocus } from "./AtlFocus";
import { getAtlTaskFocus } from "@/lib/atl/task-focus";
import { DpFileUpload } from "./DpFileUpload";
import { DpParseSection } from "./DpParseSection";
import { DpCoverTargets } from "./DpCoverTargets";
import { DpBoundariesForm } from "./DpBoundariesForm";
import { uploadDpMarkscheme, uploadDpPaper } from "../actions";
import { getDefaultDpBoundaries } from "@/lib/assessment/dp-boundaries";
import { paperPreviewPageCount } from "@/lib/assessment/paper-preview";
import { UploadedFileView } from "./UploadedFileView";

/**
 * DP branch of the assessment setup screen. Entirely separate render path from the MYP setup
 * page — nothing here is shared with (or can affect) app/assessments/[id]/setup/page.tsx's MYP
 * markup.
 */
export function DpSetup({ assessment }: { assessment: AssessmentRow }) {
  const questions = listQuestions(assessment.id);
  // The whole grade's list, shared by every class (9E and 9STD sit many of the same papers).
  const learningTargets = listLearningTargets(assessment.grade);
  const completeness = computeCompleteness(assessment.id);
  const parseApproved = isParseApproved(assessment.id);
  const defaultBoundaries = getDefaultDpBoundaries(assessment.id);
  const totalMarks = questions.reduce((sum, q) => sum + q.max_points, 0);

  return (
    <div className="max-w-3xl pb-16">
      <SetupChecklistList
        checklist={buildSetupChecklist(["files", "parse", "boundaries", "mask"], completeness.missing)}
        ready={completeness.ready}
      />

      {/* Paper + markscheme uploads */}
      <section id="setup-files" className="look-panel mt-8 scroll-mt-4">
        <h2 className="text-lg font-semibold text-slate-900">Paper &amp; markscheme</h2>
        <p className="mt-1 text-sm text-slate-600">
          Upload the exam paper and the official markscheme as separate files (PDF or .docx).
          The markscheme is the source of truth for total marks — it should already be edited
          down to the sub-parts actually covered.
        </p>
        <div className="mt-3 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <DpFileUpload
            label="Exam paper"
            hint="Used to extract the cover-page learning targets."
            currentPath={assessment.paper_file}
            action={uploadDpPaper.bind(null, assessment.id)}
          />
          <DpFileUpload
            label="Official markscheme"
            hint="Parsed into questions, sub-parts, and marks below."
            currentPath={assessment.markscheme_file}
            action={uploadDpMarkscheme.bind(null, assessment.id)}
          />
        </div>
        <UploadedFileView assessmentId={assessment.id} which="paper" storedPath={assessment.paper_file} />
        <UploadedFileView assessmentId={assessment.id} which="markscheme" storedPath={assessment.markscheme_file} />
      </section>

      {/* Markscheme parse + editor */}
      <section id="setup-parse" className="mt-10 scroll-mt-4">
        <div className="flex items-baseline justify-between">
          <h2 className="text-lg font-semibold text-slate-900">Markscheme parse</h2>
          <span className="text-sm text-slate-600">Total: {totalMarks} marks</span>
        </div>
        <p className="mt-1 text-sm text-slate-600">
          Preserves IB notation exactly: M/A/R codes, implied marks (in parentheses), follow-through
          (ft), alternative methods (METHOD 1/2, EITHER…OR), and binding Note boxes.
        </p>
        <DpParseSection
          assessmentId={assessment.id}
          questions={questions}
          hasMarkscheme={!!assessment.markscheme_file}
          parseApproved={parseApproved}
          footprints={Object.fromEntries(questions.map((q) => [q.id, getQuestionDataFootprint(q.id)]))}
        />
      </section>

      {/* Learning targets */}
      <section className="look-panel mt-10">
        <h2 className="text-lg font-semibold text-slate-900">Learning targets (cover page)</h2>
        <p className="mt-1 text-sm text-slate-600">
          Recommended, not required to activate the assessment.
        </p>
        <DpCoverTargets
          assessmentId={assessment.id}
          coverTargets={assessment.cover_targets}
          questions={questions}
          learningTargets={learningTargets}
          hasPaper={!!assessment.paper_file}
        />
      </section>

      <NewTargetsReview assessment={assessment} />

      {/* Grade boundaries */}
      <section id="setup-boundaries" className="look-panel mt-10 scroll-mt-4">
        <h2 className="text-lg font-semibold text-slate-900">Grade boundaries</h2>
        <p className="mt-1 text-sm text-slate-600">
          Percentage floor for each grade 1–7. A percentage exactly on a floor belongs to that
          (higher) band.
        </p>
        <DpBoundariesForm
          assessmentId={assessment.id}
          boundaries={assessment.boundaries}
          defaults={defaultBoundaries}
        />
      </section>

      {/* Name mask */}
      <section id="setup-mask" className="look-panel mt-10 scroll-mt-4">
        <h2 className="text-lg font-semibold text-slate-900">Name mask</h2>
        <p className="mt-1 text-sm text-slate-600">
          Defines the region blacked out before a scan is sent to the AI — same as MYP scans. Page 1
          is required; add a second page if the name is repeated there.
        </p>
        <NoNameMaskToggle assessmentId={assessment.id} on={assessment.no_name_mask} />
        {/* A Word paper cannot be drawn as a page here; say what to do instead of only "upload the paper". */}
        {!assessment.no_name_mask &&
          /\.docx$/i.test(assessment.paper_file ?? "") &&
          paperPreviewPageCount(assessment.id, assessment.paper_file) === 0 && (
            <p className="mt-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              Your paper is a Word file, and a Word file&rsquo;s pages can&rsquo;t be drawn here. To place the mask on
              the paper, upload it as a PDF instead (in Word: File, Save As, PDF); everything else reads the PDF just as
              well. Or place it on the first student scan, once the scans are uploaded.
            </p>
          )}
        {!assessment.no_name_mask &&
          (() => {
            const preview = listSubmissions(assessment.id).find((s) => (s.page_count ?? 0) >= 1) ?? null;
            return (
              <NameMaskEditor
                assessmentId={assessment.id}
                masks={assessment.name_masks}
                paperPageCount={paperPreviewPageCount(assessment.id, assessment.paper_file)}
                previewSubmissionId={preview?.id ?? null}
                previewPageCount={preview?.page_count ?? 0}
              />
            );
          })()}
      </section>

      {/* Report instructions */}
      <section className="look-panel mt-10">
        <h2 className="text-lg font-semibold text-slate-900">
          Report instructions <span className="text-sm font-normal text-slate-500">(optional)</span>
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          Tell the report writer something specific about this assessment, on top of the standard
          instructions or instead of them.
        </p>
        <ReportInstructions
          assessmentId={assessment.id}
          text={assessment.report_instructions}
          mode={assessment.report_instructions_mode}
        />
      </section>

      {/* The ATL skill this task foregrounds */}
      <section className="look-panel mt-10">
        <h2 className="text-lg font-semibold text-slate-900">
          ATL focus skill <span className="text-sm font-normal text-slate-500">(optional)</span>
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          The approach-to-learning skill this task shows best. Each report then records what the paper showed for it,
          beside the Self-Management note every report carries. It is evidence for the Self-Direction level you report,
          not part of the grade.
        </p>
        <AtlFocus assessmentId={assessment.id} cluster={getAtlTaskFocus(assessment.id)?.cluster ?? null} where={getAtlTaskFocus(assessment.id)?.where ?? ""} />
      </section>
    </div>
  );
}
