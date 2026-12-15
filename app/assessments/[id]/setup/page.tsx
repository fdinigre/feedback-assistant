import { criterionNames, getSubject } from "@/lib/profiles/subjects";
import { wordingFor } from "@/lib/profiles/marking";
import { getSubjectGuide, guideYear } from "@/lib/guides/store";
import { guideDescriptorsFor } from "@/lib/guides/descriptors";
import { fillDescriptorsFromGuideAction } from "@/app/guides/actions";
import { SubmitButton } from "@/app/_components/SubmitButton";
import { buildSetupChecklist, type SetupPartKey } from "@/lib/assessment/setup-checklist";
import { Help } from "@/app/_components/Help";
import { AssessmentSteps } from "../_components/AssessmentSteps";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  solutionIsExemplar,
  countCriterionLevels,
  getAssessment,
  getQuestionDataFootprint,
  listLearningTargets,
  getDescriptorFootprint,
  listLevelThresholds,
  listRubricDescriptors,
  listQuestions,
  listRubrics,
  listSubmissions,
  listTaskDocuments,
  listWorkedSolutions,
  getClass,
} from "@/lib/db/queries";
import { computeCompleteness } from "@/lib/assessment/completeness";
import { LEVEL_BANDS, usesLevelThresholds } from "@/lib/assessment/bands";
import {
  addQuestion,
  deleteQuestionAction,
  moveQuestion,
  saveQuestionWorkedSolution,
  saveRubric,
  saveRubricDescriptorsAction,
  saveWholeWorkedSolution,
  updateQuestionAction,
} from "@/lib/assessment/actions";
import { Breadcrumb } from "@/app/_components/Breadcrumb";
import { NameMaskEditor } from "./_components/NameMaskEditor";
import { NoNameMaskToggle } from "./_components/NoNameMaskToggle";
import { CriterionASource } from "./_components/CriterionASource";
import { criteriaJudgedOnRubric, criteriaWithRubric } from "@/lib/profiles/marking";
import { ReportInstructions } from "./_components/ReportInstructions";
import { AtlFocus } from "./_components/AtlFocus";
import { getAtlTaskFocus } from "@/lib/atl/task-focus";
import { LearningTargetCombobox } from "./_components/LearningTargetCombobox";
import { NewTargetsReview } from "./_components/NewTargetsReview";
import { PaperAutofill } from "./_components/PaperAutofill";
import { WorkedSolutionUpload } from "./_components/WorkedSolutionUpload";
import { ThresholdsForm } from "./_components/ThresholdsForm";
import { ProposeKey } from "./_components/ProposeKey";
import { TestVersions } from "./_components/TestVersions";
import { getVersions, listVersionKeys, listVersionSolutions, versionPaper } from "@/lib/assessment/versions";
import { saveVersionSolutionAction } from "@/lib/assessment/version-actions";
import { isFmTest, isProject } from "@/lib/assessment/course";
import { DpSetup } from "./_components/DpSetup";
import { RemoveQuestionButton } from "./_components/RemoveQuestionButton";
import { RubricDescriptorEditor } from "./_components/RubricDescriptorEditor";
import { ProposeDescriptors } from "./_components/ProposeDescriptors";
import { TaskDocuments } from "./_components/TaskDocuments";
import { AnswerShape } from "./_components/AnswerShape";
import { NotesForm } from "./_components/NotesForm";
import { CriteriaEditor } from "./_components/CriteriaEditor";
import { ConvertToProject } from "./_components/ConvertToProject";
import { SolutionRole } from "./_components/SolutionRole";
import { ALL_CRITERIA } from "@/lib/assessment/criteria";
import { RUBRIC_SOURCE_KINDS } from "@/lib/assessment/task-document-kinds";
import { paperPreviewPageCount } from "@/lib/assessment/paper-preview";

export default async function AssessmentSetupPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const assessmentId = Number(id);
  const assessment = getAssessment(assessmentId);
  if (!assessment) notFound();

  // DP assessments render an entirely separate setup flow (paper/markscheme upload, markscheme
  // parse editor, learning targets, grade boundaries) — the MYP markup below is untouched.
  if (assessment.programme === "DP") {
    return (
      <div>
        <Breadcrumb
          items={[
            { label: "Assessments", href: "/assessments" },
            { label: assessment.title, href: `/assessments/${assessmentId}` },
            { label: "Setup" },
          ]}
        />
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold tracking-tight">Setup — {assessment.title}</h1>
          <Link
            href={`/assessments/${assessmentId}`}
            className="text-sm text-slate-600 hover:underline"
          >
            Back to assessment
          </Link>
        </div>
        <AssessmentSteps assessmentId={assessmentId} />
        <DpSetup assessment={assessment} />
      </div>
    );
  }

  const questions = listQuestions(assessmentId);
  const thresholds = listLevelThresholds(assessmentId);
  const workedSolutions = listWorkedSolutions(assessmentId);
  const rubrics = listRubrics(assessmentId);
  const descriptors = listRubricDescriptors(assessmentId);
  // What a removed descriptor would take with it, so the editor can say so before it goes.
  const descriptorFootprints = Object.fromEntries(
    descriptors.map((d) => [d.id, getDescriptorFootprint(d.id)])
  );
  // The whole grade's list, shared by every class (9E and 9STD sit many of the same papers).
  const learningTargets = listLearningTargets(assessment.grade);
  const completeness = computeCompleteness(assessmentId);

  const wholeSolution = workedSolutions.find((ws) => ws.question_id === null);
  const perQuestionSolutions = new Map(
    workedSolutions
      .filter((ws) => ws.question_id !== null)
      .map((ws) => [ws.question_id as number, ws])
  );
  const targetsById = new Map(learningTargets.map((t) => [t.id, t]));
  // Every criterion judged against descriptors rather than arithmetic. C belongs here:
  // the grader already reads a Criterion C rubric, but there was nowhere to write one.
  // A project judges every criterion on descriptors, Criterion A included: there
  // are no marks for A to be arithmetic on.
  const project = isProject(assessment);
  const rubricCriteria = project
    ? assessment.criteria
    : criteriaWithRubric(assessment);
  // A B or D task is defined by its documents — task sheet, template, checklist,
  // exemplar — and no two come with the same set, so it gets a list of them where a
  // test gets its one blank paper. (C alone never stands; with A it is a test.)
  const subjectKey = assessment.class_id !== null ? getClass(assessment.class_id)?.subject ?? null : null;
  const isRubricTask = project || criteriaJudgedOnRubric(assessment, subjectKey).length > 0;
  const taskDocuments = isRubricTask ? listTaskDocuments(assessmentId) : [];
  const descriptorSource: "documents" | "paper" | null = taskDocuments.some(
    (d) => RUBRIC_SOURCE_KINDS.includes(d.kind)
  )
    ? "documents"
    : assessment.paper_file
      ? "paper"
      : null;
  const fmTest = isFmTest(assessment);
  // Versions of a points test (A, B, C): [] for every other assessment.
  const versions = fmTest ? getVersions(assessmentId) : [];
  const versionKey = new Map(
    (versions.length > 0 ? listVersionSolutions(assessmentId) : []).map((r) => [`${r.question_id}:${r.version}`, r.content] as const)
  );
  const versionKeys = versions.length > 0 ? listVersionKeys(assessmentId) : new Map<string, string>();
  const versionPapersMissing = versions.filter((v) => !versionPaper(assessment, versions, v.label)).map((v) => v.label);
  // The level band sorts a question into a Criterion A threshold band, so it is
  // only asked for when the assessment has Criterion A. Without it (and without
  // the Financial Math variant picker) the question row loses a column.
  const showBand = usesLevelThresholds(assessment);
  const questionRowCols =
    fmTest || showBand
      ? "sm:grid-cols-[90px_100px_110px_1fr_auto]"
      : "sm:grid-cols-[90px_100px_1fr_auto]";
  const totalPoints = questions
    .filter((q) => q.variant !== "modified")
    .reduce((sum, q) => sum + q.max_points, 0);
  const modifiedTotal = questions
    .filter((q) => q.variant !== "standard")
    .reduce((sum, q) => sum + q.max_points, 0);
  const hasVariants = questions.some((q) => q.variant !== null);
  // The class's confirmed subject guide, if there is one: a criterion with no
  // descriptors yet can be started from it.
  const guideSubject = getSubject(assessment.class_id !== null ? getClass(assessment.class_id)?.subject : null);
  const classGuide = guideSubject ? getSubjectGuide(guideSubject.key, guideYear(guideSubject.programme)) : undefined;
  const guideRowsFor = (criterion: string): number =>
    classGuide?.status === "confirmed" ? guideDescriptorsFor(classGuide.content, criterion).length : 0;

  return (
    <div className="max-w-3xl pb-16">
      <Breadcrumb
        items={[
          { label: "Assessments", href: "/assessments" },
          { label: assessment.title, href: `/assessments/${assessmentId}` },
          { label: "Setup" },
        ]}
      />
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold tracking-tight">Setup — {assessment.title}</h1>
        <Link href={`/assessments/${assessmentId}`} className="text-sm text-slate-600 hover:underline">
          Back to assessment
        </Link>
      </div>
      <AssessmentSteps assessmentId={assessmentId} />

      {(() => {
        // The parts this assessment needs, in the order to do them. A project is
        // judged on its criteria and rubric alone; a test also has questions, a
        // key and names to hide.
        const parts: SetupPartKey[] = project
          ? ["criteria", "rubric"]
          : [
              "questions",
              "key",
              ...(usesLevelThresholds(assessment) ? (["thresholds"] as SetupPartKey[]) : []),
              ...(rubricCriteria.length > 0 ? (["rubric"] as SetupPartKey[]) : []),
              "mask",
            ];
        const checklist = buildSetupChecklist(parts, completeness.missing);
        const current = checklist.findIndex((part) => !part.done);
        return (
          <>
          <div id="setup-parts" className="mt-4 scroll-mt-4 rounded-lg border border-slate-200 bg-white p-5">
            <p className={`text-sm font-medium ${completeness.ready ? "text-emerald-700" : "text-slate-900"}`}>
              {completeness.ready
                ? "Setup is complete. The papers can be uploaded and marked."
                : "Setup has these parts. Do them in order; each links to its place on this page."}
            </p>
            <ol className="mt-3 space-y-2">
              {checklist.map((part, i) => (
                <li key={part.key} className="flex items-start gap-3">
                  <span
                    aria-hidden
                    className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                      part.done
                        ? "bg-emerald-100 text-emerald-800"
                        : i === current
                          ? "bg-blue-600 text-white"
                          : "bg-slate-100 text-slate-600"
                    }`}
                  >
                    {part.done ? "✓" : i + 1}
                  </span>
                  <div className="min-w-0 text-sm">
                    <a href={`#${part.anchor}`} className="font-medium text-slate-900 underline-offset-2 hover:underline">
                      {part.title}
                    </a>
                    {part.missing.map((m) => (
                      <p key={m} className="text-amber-800">
                        Still needed: {m}
                      </p>
                    ))}
                  </div>
                </li>
              ))}
            </ol>
          </div>

          {/* The same list, kept in view while the page scrolls: pinned in the right
              margin on a wide window, and as a way back to the list on a narrow one.
              Following a link in the list above used to leave it behind. */}
          <nav
            aria-label="Setup parts"
            className="fixed right-6 top-28 z-20 hidden w-52 rounded-lg border border-slate-200 bg-white p-4 min-[1400px]:block print:hidden"
          >
            <p className="text-xs font-medium uppercase tracking-wider text-slate-600">Setup parts</p>
            <ol className="mt-2 space-y-1.5">
              {checklist.map((part, i) => (
                <li key={part.key}>
                  <a href={`#${part.anchor}`} className="flex items-start gap-2 text-sm text-slate-800 hover:underline">
                    <span
                      aria-hidden
                      className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold ${
                        part.done
                          ? "bg-emerald-100 text-emerald-800"
                          : i === current
                            ? "bg-blue-600 text-white"
                            : "bg-slate-100 text-slate-600"
                      }`}
                    >
                      {part.done ? "✓" : i + 1}
                    </span>
                    <span>{part.title}</span>
                  </a>
                </li>
              ))}
            </ol>
          </nav>
          <a
            href="#setup-parts"
            className="fixed bottom-6 right-6 z-20 rounded-full border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-800 shadow-sm hover:bg-slate-50 min-[1400px]:hidden print:hidden"
          >
            ↑ Setup parts
          </a>
          </>
        );
      })()}

      {/* How the work comes in is part of setting the task up, so it is said here
          like any other setting — with the one change that can be made after the
          fact (a task set up as a test that is really a project) beside it. */}
      <section className="look-panel mt-8">
        <h2 id="setup-handin" className="scroll-mt-4 text-lg font-semibold text-slate-900">
          How the work is handed in
        </h2>
        <p className="mt-1 text-sm text-slate-700">
          {project
            ? "As files (a project): each student hands in documents, spreadsheets or a report, read as typed and judged on each criterion's descriptors."
            : fmTest
              ? "On paper, as a points test: scanned papers, marked question by question for a score out of the total."
              : isRubricTask
                ? "On paper, as a task marked on the criteria: scanned work, read by the app and judged against the rubric."
                : "On paper, as a test: scanned papers, marked question by question against your worked solution."}
        </p>
        {!fmTest && !project && isRubricTask && (
          <ConvertToProject assessmentId={assessmentId} questionCount={questions.length} />
        )}
      </section>

      {/* Criteria, for when one was missed when the assessment was created. A
          points-only test is not marked on criteria at all. */}
      {!fmTest && (
        <section className="look-panel mt-8">
          <h2 id="setup-criteria" className="scroll-mt-4 text-lg font-semibold text-slate-900">Criteria</h2>
          <CriteriaEditor
            assessmentId={assessmentId}
            criteria={assessment.criteria}
            names={criterionNames(
              assessment.class_id !== null ? getClass(assessment.class_id)?.subject : null
            )}
            gradedCounts={Object.fromEntries(ALL_CRITERIA.map((c) => [c, countCriterionLevels(assessmentId, c)]))}
          />
          {!project && assessment.criteria.includes("A") && (
            <CriterionASource
              assessmentId={assessmentId}
              byDescriptors={assessment.a_by_descriptors === true}
              criterionName={criterionNames(subjectKey).A}
            />
          )}
        </section>
      )}

      {isRubricTask ? (
        /* A B/D task: every document it came with, read by the grader beside the work. */
        <section className="look-panel mt-8">
          <h2 id="setup-documents" className="scroll-mt-4 text-lg font-semibold text-slate-900">Task documents</h2>
          <p className="mt-1 text-sm text-slate-600">
            Everything this task came with. The grader reads all of them beside every
            student&apos;s work, each the way its label says: the template&apos;s headings are not
            the student&apos;s writing, an exemplar shows a standard rather than the only route to
            it, and the descriptors below decide the level.
          </p>
          {assessment.paper_file && !taskDocuments.some((d) => d.file_path === assessment.paper_file) && (
            <p className="mt-2 text-sm text-slate-600">
              The task paper uploaded earlier is still on file — its questions are below. Add it
              here too if the grader should read it.
            </p>
          )}
          <div className="mt-3">
            <TaskDocuments assessmentId={assessmentId} documents={taskDocuments} />
          </div>
          {project && (
            <p className="mt-3 rounded-md border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              For a project the template matters twice: the grader knows what was handed to the
              students, and a spreadsheet template with a <span className="font-medium">Teacher Key</span>{" "}
              tab is what each student&apos;s .xlsx is checked against (live formulas, hard-coded
              cells). No worked solution is needed — every student&apos;s numbers are their own, so the
              mathematics is checked from each student&apos;s inputs.
            </p>
          )}
          {/* Before the name mask: reading the parts off the task sheet is what makes
              the sheet the paper, and the mask has no page to show until then. */}
          {!project && questions.length === 0 && (
            <AnswerShape
              assessmentId={assessmentId}
              hasTaskSheet={taskDocuments.some((d) => d.kind === "task")}
            />
          )}
        </section>
      ) : (
        /* The blank test comes first: it fills the question list in, and the
           name mask is far easier to place once its pages can be previewed. */
        <section className="look-panel mt-8">
          <h2 className="text-lg font-semibold text-slate-900">Blank test<Help term="blankTest" label="a blank test" /></h2>
          {assessment.paper_file && (
            <p className="mt-1 text-sm text-emerald-700">
              A blank test is uploaded ({/\.docx$/i.test(assessment.paper_file) ? "Word" : "PDF"}). Upload
              again to replace it; questions already in the list are kept.
            </p>
          )}
          <div className="mt-3">
            <PaperAutofill assessmentId={assessmentId} />
          </div>
        </section>
      )}

      {fmTest && (
        <section className="look-panel mt-8">
          <h2 id="setup-versions" className="scroll-mt-4 text-lg font-semibold text-slate-900">Versions</h2>
          <TestVersions
            assessmentId={assessmentId}
            hasBlankTest={assessment.paper_file !== null}
            versions={versions.map((v, i) => ({
              label: v.label,
              hasPaper: i === 0 ? assessment.paper_file !== null : v.paperFile !== null,
              key: versionKeys.get(v.label) ?? "",
            }))}
          />
        </section>
      )}

      {/* Name mask. A project is typed files: names in the text are taken out as it
          is read, and a page with a name on it is never sent as an image. */}
      {!project && (
      <section className="look-panel mt-10">
        <h2 id="setup-mask" className="scroll-mt-4 text-lg font-semibold text-slate-900">Name mask<Help term="nameMask" label="a name mask" /></h2>
        <p className="mt-1 text-sm text-slate-600">
          Defines the region blacked out before a scan is sent to the AI. Page 1 is required; add a
          second page if the name is repeated there (e.g. a header on page 2).
        </p>
        <NoNameMaskToggle assessmentId={assessmentId} on={assessment.no_name_mask} />
        {!assessment.no_name_mask &&
          isRubricTask &&
          !assessment.paper_file &&
          (() => {
            // What the preview falls back to without a paper (lib/assessment/paper-preview.ts).
            const sheet = (["task", "template"] as const)
              .map((kind) => taskDocuments.find((d) => d.kind === kind && /\.pdf$/i.test(d.file_path ?? "")))
              .find((d) => d !== undefined);
            return (
              <p className="mt-2 text-sm text-slate-600">
                {sheet
                  ? `The preview shows ${sheet.kind === "task" ? "the task sheet" : "the template"}, ${sheet.original_name}. If the students hand in a document of their own instead, check the mask against one student's page 1 once their work is uploaded.`
                  : "When the students hand in their own document rather than a paper of yours, upload one student's work on the submissions page first: the mask is then placed on their page 1."}
              </p>
            );
          })()}
        {!assessment.no_name_mask &&
          (() => {
            const preview = listSubmissions(assessmentId).find((s) => (s.page_count ?? 0) >= 1) ?? null;
            return (
              <NameMaskEditor
                assessmentId={assessmentId}
                masks={assessment.name_masks}
                paperPageCount={paperPreviewPageCount(assessment.id, assessment.paper_file)}
                previewSubmissionId={preview?.id ?? null}
                previewPageCount={preview?.page_count ?? 0}
              />
            );
          })()}
      </section>
      )}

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
          assessmentId={assessmentId}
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
        <AtlFocus assessmentId={assessmentId} cluster={getAtlTaskFocus(assessmentId)?.cluster ?? null} where={getAtlTaskFocus(assessmentId)?.where ?? ""} />
      </section>

      {/* Questions, thresholds and the worked solution: a test's. A project has
          none — its files are judged on the descriptors below. */}
      {!project && (<>
      <NewTargetsReview assessment={assessment} />

      <section className="mt-10">
        <div className="flex items-baseline justify-between">
          <h2 id="setup-questions" className="scroll-mt-4 text-lg font-semibold text-slate-900">Questions</h2>
          <span className="text-sm text-slate-600">
            Total: {totalPoints} points
            {hasVariants ? ` · modified version: ${modifiedTotal} points` : ""}
          </span>
        </div>
        {isRubricTask && questions.length === 0 && (
          <p className="mt-1 text-sm text-slate-600">
            Choose how the students answer the task, under the task documents above.
          </p>
        )}
        {fmTest && (
          <p className="mt-1 text-sm text-slate-600">
            Scored as points out of {totalPoints}. Upload the blank test above to fill the list in,
            then propose the answer key below. &ldquo;Applies to&rdquo; lets a question belong only to
            the standard or the modified version of the test.
          </p>
        )}

        <div className="mt-4 space-y-3">
          {questions.map((q, idx) => {
            const target = q.learning_target_id ? targetsById.get(q.learning_target_id) : undefined;
            return (
              <form
                key={q.id}
                action={updateQuestionAction.bind(null, assessmentId, q.id)}
                className={`grid grid-cols-1 gap-3 rounded-md border border-slate-200 p-3 sm:items-center ${questionRowCols}`}
              >
                <input
                  name="number"
                  defaultValue={q.number}
                  placeholder="e.g. 3b"
                  className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                />
                <input
                  name="max_points"
                  type="number"
                  step="0.5"
                  min="0"
                  defaultValue={q.max_points}
                  className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                />
                {fmTest ? (
                  <select
                    name="variant"
                    defaultValue={q.variant ?? ""}
                    title="Applies to"
                    className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                  >
                    <option value="">Everyone</option>
                    <option value="standard">Standard only</option>
                    <option value="modified">Modified only</option>
                  </select>
                ) : showBand ? (
                  <select
                    name="level_band"
                    defaultValue={q.level_band ?? undefined}
                    className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                  >
                    {LEVEL_BANDS.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                ) : null}
                <div>
                  <LearningTargetCombobox
                    name="learning_target_name"
                    targets={learningTargets}
                    defaultValue={target?.name}
                  />
                  {target?.status === "proposed" && (
                    <Link href="/targets/library" className="mt-1 block text-xs text-amber-700 underline underline-offset-2">
                      New wording, waiting for approval
                    </Link>
                  )}
                </div>
                <div className="flex items-center gap-1">
                  <SubmitButton pendingLabel="Working…" className="rounded-md border border-slate-300 px-2 py-1.5 text-xs font-medium hover:bg-slate-50">
                    Save
                  </SubmitButton>
                  <button
                    formAction={moveQuestion.bind(null, assessmentId, q.id, "up")}
                    disabled={idx === 0}
                    className="rounded-md border border-slate-300 px-2 py-1.5 text-xs disabled:opacity-30"
                  >
                    ↑
                  </button>
                  <button
                    formAction={moveQuestion.bind(null, assessmentId, q.id, "down")}
                    disabled={idx === questions.length - 1}
                    className="rounded-md border border-slate-300 px-2 py-1.5 text-xs disabled:opacity-30"
                  >
                    ↓
                  </button>
                  <RemoveQuestionButton
                    number={q.number}
                    footprint={getQuestionDataFootprint(q.id)}
                    formAction={deleteQuestionAction.bind(null, assessmentId, q.id)}
                  />
                </div>
              </form>
            );
          })}
        </div>

        <form
          action={addQuestion.bind(null, assessmentId)}
          className={`mt-4 grid grid-cols-1 gap-3 rounded-md border border-dashed border-slate-300 p-3 sm:items-center ${questionRowCols}`}
        >
          <input
            name="number"
            placeholder="Number (e.g. 3b)"
            required
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          />
          <input
            name="max_points"
            type="number"
            step="0.5"
            min="0"
            placeholder="Max points"
            required
            className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          />
          {fmTest ? (
            <select
              name="variant"
              defaultValue=""
              title="Applies to"
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            >
              <option value="">Everyone</option>
              <option value="standard">Standard only</option>
              <option value="modified">Modified only</option>
            </select>
          ) : showBand ? (
            <select
              name="level_band"
              defaultValue={LEVEL_BANDS[0]}
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm"
            >
              {LEVEL_BANDS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          ) : null}
          <LearningTargetCombobox name="learning_target_name" targets={learningTargets} />
          <SubmitButton pendingLabel="Working…" className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700">
            Add question
          </SubmitButton>
        </form>
      </section>

      {/* Level thresholds — Criterion A only; B/C/D are marked against the rubric,
          and a points-only test has no levels at all. */}
      {usesLevelThresholds(assessment) && (
      <section className="look-panel mt-10">
        <h2 id="setup-thresholds" className="scroll-mt-4 text-lg font-semibold text-slate-900">Level thresholds<Help term="levelThresholds" label="a level threshold" /></h2>
        <p className="mt-1 text-sm text-slate-600">
          Minimum points needed to reach each Criterion A level (1-8), following your existing
          markscheme practice.
        </p>
        <ThresholdsForm assessmentId={assessmentId} thresholds={thresholds} />
      </section>
      )}

      {/* Worked solution */}
      <section className="look-panel mt-10">
        <h2 id="setup-key" className="scroll-mt-4 text-lg font-semibold text-slate-900">
          {fmTest ? "Answer key" : "Worked solution"}
          <Help term={fmTest ? "answerKey" : "workedSolution"} label={fmTest ? "an answer key" : "a worked solution"} />
        </h2>
        <p className="mt-1 text-sm text-slate-600">
          {fmTest
            ? "The key the grader marks against: answers, mark splits, and the rubric for any short-answer question. Have the app propose one from the blank test (and your Word key, if you upload one), then approve or edit it."
            : isRubricTask
              ? "Not needed when an exemplar or a worked solution is among the task documents above. Write here anything they don't say — what you will accept, how follow-through works on this task."
              : "Whole-assessment notes: full/partial credit rules, including follow-through."}
        </p>
        {!fmTest && <SolutionRole assessmentId={assessmentId} exemplar={solutionIsExemplar(assessmentId)} />}
        {versions.length > 0 && (
          <p className="mt-2 rounded-md border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
            This test has versions: upload each version&rsquo;s key under{" "}
            <a href="#setup-versions" className="font-medium underline">Versions</a>. What you write in the box below
            applies to every version (general rules such as rounding and follow-through).
          </p>
        )}
        {!isRubricTask && versions.length === 0 && (
          <div className="mt-3">
            <WorkedSolutionUpload assessmentId={assessmentId} />
          </div>
        )}
        {fmTest && (
          <div className="mt-3">
            <ProposeKey
              assessmentId={assessmentId}
              hasPaper={assessment.paper_file !== null}
              questionCount={questions.length}
              blockedReason={
                assessment.paper_file !== null && versionPapersMissing.length > 0
                  ? `Upload the blank paper for Version ${versionPapersMissing.join(", ")} (under Versions) first.`
                  : null
              }
              versionLabels={versions.map((v) => v.label)}
            />
          </div>
        )}
        <div className="mt-3">
          <NotesForm
            action={saveWholeWorkedSolution.bind(null, assessmentId)}
            defaultValue={wholeSolution?.content ?? ""}
            rows={8}
            placeholder="General notes: full/partial credit, follow-through rules..."
            label="Save worked solution notes"
            primary
          />
        </div>

        {questions.length > 0 && (
          <div className="mt-6 space-y-4">
            <h3 className="text-sm font-semibold text-slate-800">Per-question notes (optional)</h3>
            {questions.map((q) => (
              <div key={q.id} className="space-y-1">
                <p className="text-xs font-medium text-slate-600">Question {q.number}</p>
                {versions.length > 0 && (
                  <p className="text-xs text-slate-500">All versions, unless a version has its own key below</p>
                )}
                <NotesForm
                  action={saveQuestionWorkedSolution.bind(null, assessmentId, q.id)}
                  defaultValue={perQuestionSolutions.get(q.id)?.content ?? ""}
                  rows={3}
                  placeholder={versions.length > 0 ? "The key for every version" : "Optional: notes specific to this question"}
                />
                {versions.length > 0 && (
                  <details
                    open={versions.some((v) => versionKey.has(`${q.id}:${v.label}`))}
                    className="rounded-md border border-slate-200 bg-slate-50 px-3 py-2"
                  >
                    <summary className="cursor-pointer text-xs font-medium text-slate-700">
                      Different on each version
                      {versions.some((v) => versionKey.has(`${q.id}:${v.label}`)) &&
                        ` (own key: ${versions.filter((v) => versionKey.has(`${q.id}:${v.label}`)).map((v) => v.label).join(", ")})`}
                    </summary>
                    <div className="mt-2 space-y-2">
                      {versions.map((v) => (
                        <div key={v.label} className="space-y-1">
                          <p className="text-xs font-medium text-slate-600">Version {v.label}</p>
                          <NotesForm
                            action={saveVersionSolutionAction.bind(null, assessmentId, q.id, v.label)}
                            defaultValue={versionKey.get(`${q.id}:${v.label}`) ?? ""}
                            rows={3}
                            placeholder="Empty: this version uses the key above"
                          />
                        </div>
                      ))}
                    </div>
                  </details>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
      </>)}

      {/* Rubrics */}
      {rubricCriteria.length > 0 && (
        <section className="look-panel mt-10">
          <h2 id="setup-rubric" className="scroll-mt-4 text-lg font-semibold text-slate-900">
            What{" "}
            {rubricCriteria.length === 1
              ? `Criterion ${rubricCriteria[0]} is`
              : `Criteria ${rubricCriteria.slice(0, -1).join(", ")} and ${rubricCriteria[rubricCriteria.length - 1]} are`}{" "}
            marked against
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            {project
              ? "The band descriptors below are what each criterion is judged against, across the whole deliverable. Have them read off the rubric document above. A band descriptor"
              : "The band descriptors below are the anchor — the worked solution above is only a reference, since student solution paths may legitimately differ. A band descriptor"}{" "}
            usually asks for several things at once, so it is split into one requirement per row:
            the grader says which were met and you tick them off while reviewing, and the level
            stays yours to set. Most tasks print this table, so it can be read straight off the
            task.
          </p>
          <ProposeDescriptors assessmentId={assessmentId} source={descriptorSource} />
          <div className="mt-3 space-y-8">
            {rubricCriteria.map((c) => {
              const rubric = rubrics.find((r) => r.criterion === c);
              const hasNotes = (rubric?.content ?? "").trim().length > 0;
              return (
                <div key={c}>
                  {/* A criterion with no rows yet can start from the class's confirmed
                      guide: the general descriptors, to adapt to this task. */}
                  {descriptors.filter((d) => d.criterion === c).length === 0 &&
                    guideRowsFor(c) > 0 && (
                      <form
                        action={fillDescriptorsFromGuideAction.bind(null, assessmentId, c)}
                        className="mb-3 flex flex-wrap items-center gap-3 rounded-md border border-blue-200 bg-blue-50 px-4 py-3"
                      >
                        <p className="min-w-0 flex-1 text-sm text-blue-900">
                          Criterion {c} has no descriptors yet. Your subject guide has {guideRowsFor(c)} for
                          it, one per strand per level band. They are the general ones: adapt them to this
                          task once they are in.
                        </p>
                        <SubmitButton
                          pendingLabel="Adding…"
                          className="rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
                        >
                          Use the guide&rsquo;s descriptors
                        </SubmitButton>
                      </form>
                    )}
                  <RubricDescriptorEditor
                    criterion={c}
                    descriptors={descriptors.filter((d) => d.criterion === c)}
                    footprints={descriptorFootprints}
                    action={saveRubricDescriptorsAction.bind(null, assessmentId, c)}
                  />

                  {/* The free-text rubric predates the descriptors and now plays a smaller
                      part: notes the table cannot hold. Open when something is written in
                      it, tucked away when there is nothing to see. */}
                  <details className="mt-2" open={hasNotes || project || undefined}>
                    <summary className="cursor-pointer text-xs text-slate-500 hover:text-slate-700">
                      {project && !wordingFor(subjectKey).mathematics
                        ? `How Criterion ${c} is judged from the files (needed)`
                        : `Extra notes for Criterion ${c} (optional)`}
                    </summary>
                    <div className="mt-2 space-y-1">
                      <p className="text-xs text-slate-500">
                        {project && !wordingFor(subjectKey).mathematics
                          ? `Where in the students' files Criterion ${c} shows, and what you look for there — e.g. "the method section of the report: a testable question, controlled variables, a safe method"; "the data sheet: processed data with units and uncertainties". The grader has no built-in idea of this for your subject, so it reads this beside the descriptors. The descriptors win where the two disagree.`
                          : project
                          ? `What Criterion ${c} looks for in this project that the rubric doesn't spell out — e.g. "check APR vs APY and the monthly rate", "the audience is the client, not the teacher". The grader's own guidance is general; this is where the unit's specifics go. The descriptors win where the two disagree.`
                          : "Anything the descriptors do not say — how you read a command term for this task, what you will accept as verification. The grader sees it alongside them, and the descriptors win where the two disagree."}
                      </p>
                      <NotesForm
                        action={saveRubric.bind(null, assessmentId, c)}
                        defaultValue={rubric?.content ?? ""}
                        rows={5}
                        label="Save notes"
                      />
                    </div>
                  </details>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
}
