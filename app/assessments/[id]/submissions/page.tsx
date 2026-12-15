import { SubmitButton } from "@/app/_components/SubmitButton";
import { AssessmentSteps } from "../_components/AssessmentSteps";
import path from "node:path";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getAssessment,
  getMarksSheet,
  getReport,
  hasErrorTags,
  hasSkillTags,
  listClasses,
  listCriterionLevels,
  listGradings,
  listQuestions,
  listSubmissions,
  listStudentsShown,
  listAnnotatedSubmissionIds,
  getStudentShown,
} from "@/lib/db/queries";
import type { StudentRow, SubmissionRow, SubmissionStatus } from "@/lib/types";
import {
  findDuplicateSubmissionIds,
  isPageCountWarning,
  isSettledWarning,
  warningsWithoutMissingNameMask,
} from "@/lib/intake/batch";
import { Breadcrumb } from "@/app/_components/Breadcrumb";
import { LookStats } from "@/app/_components/LookStats";
import { warningFix } from "@/lib/intake/warning-fix";
import { warningsForCurrentQuestions } from "@/lib/intake/question-warnings";
import { acceptPageCountAction, addPaperlessAction, dismissWarningAction, assignStudent, markAbsent, saveScratchPages, undoAbsent } from "./actions";
import { DpSubmissionPipeline } from "./_components/DpSubmissionPipeline";
import { RunAllPipeline, type BatchItem } from "./_components/RunAllPipeline";
import { isFmTest, isProject } from "@/lib/assessment/course";
import { ApproveAllReports } from "./_components/ApproveAllReports";
import { AnnotateAll } from "./_components/AnnotateAll";
import { annotateBlock } from "@/lib/pipeline/annotate";
import { MarksImport } from "./_components/MarksImport";
import { TypedMarks } from "./_components/TypedMarks";
import { buildTypedMarksGrid } from "@/lib/marks-import/typed";
import { GradesTable } from "./_components/GradesTable";
import { GradeAddedCriterion } from "./_components/GradeAddedCriterion";
import { StudentPicker, type PickerGroup } from "./_components/StudentPicker";
import { buildGradesTable } from "@/lib/assessment/grades-table";
import { listSheetDifferences, openCombinedDifferences } from "@/lib/marks-import/pending";
import { DeleteSubmissionButton } from "./_components/DeleteSubmissionButton";
import { DetectVersions, PaperVersionSelect } from "./_components/PaperVersion";
import { getVersions, submissionVersions } from "@/lib/assessment/versions";
import { SubmissionFiles } from "./_components/SubmissionFiles";
import { subjectKeyOf } from "@/lib/profiles/assessment-subject";
import { wordingFor } from "@/lib/profiles/marking";

const DP_TYPE_LABEL: Record<string, string> = {
  quiz: "Quiz (formative)",
  unit_test: "Unit test (summative)",
};

const STATUS_LABEL: Record<SubmissionStatus, string> = {
  uploaded: "Uploaded",
  assigned: "Assigned",
  transcribed: "Transcribed",
  graded: "Graded",
  reviewed: "Reviewed",
  absent: "Absent",
};

// Statuses at or beyond "assigned" get a Review link (spec item 6).
const REVIEW_ELIGIBLE: SubmissionStatus[] = [
  "assigned",
  "transcribed",
  "graded",
  "reviewed",
];

type FailedUpload = { filename: string; error: string };

export default async function SubmissionsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ uploaded?: string; failed?: string; failedFor?: string; split?: string; notes?: string }>;
}) {
  const { id } = await params;
  const assessmentId = Number(id);
  const assessment = Number.isInteger(assessmentId) ? getAssessment(assessmentId) : undefined;
  if (!assessment) notFound();

  const { uploaded: uploadedRaw, failed: failedRaw, failedFor: failedForRaw, split: splitRaw, notes: notesRaw } = await searchParams;
  // Files added to one student's row that were refused: shown on that row too, where the page lands.
  const failedFor = failedForRaw ? Number(failedForRaw) : null;
  const uploadedCount = uploadedRaw ? Number(uploadedRaw) : 0;
  let failedUploads: FailedUpload[] = [];
  if (failedRaw) {
    try {
      failedUploads = JSON.parse(failedRaw) as FailedUpload[];
    } catch {
      failedUploads = [];
    }
  }
  // Set when one PDF of the whole class was cut into tests of this many pages.
  const splitPages = splitRaw ? Number(splitRaw) : 0;
  let uploadNotes: string[] = [];
  if (notesRaw) {
    try {
      uploadNotes = JSON.parse(notesRaw) as string[];
    } catch {
      uploadNotes = [];
    }
  }

  const submissions = listSubmissions(assessmentId);
  // A test printed in versions (A, B, C): each paper says which one it is.
  const versionLabels = getVersions(assessmentId).map((v) => v.label);
  const paperVersions = versionLabels.length > 0 ? submissionVersions(assessmentId) : new Map<number, string>();
  // An assessment belongs to exactly one class, so only that class's students
  // can be assigned a scan or marked absent. Rows created before assessments
  // were class-scoped have class_id NULL and keep the old grade-wide roster.
  const allClasses = listClasses();
  const classes =
    assessment.class_id !== null
      ? allClasses.filter((c) => c.id === assessment.class_id)
      : allClasses.filter((c) => c.grade === assessment.grade);
  const classGroups = classes.map((cls) => ({ cls, students: listStudentsShown(cls.id) }));
  const studentById = new Map<number, StudentRow & { className: string }>();
  for (const group of classGroups) {
    for (const student of group.students) {
      studentById.set(student.id, { ...student, className: group.cls.name });
    }
  }

  const pdfSubmissions = submissions.filter((s): s is SubmissionRow & { pdf_path: string } => s.pdf_path !== null);
  const absentSubmissions = submissions.filter((s) => s.status === "absent");
  const assignedStudentIds = new Set(
    submissions.filter((s) => s.student_id !== null).map((s) => s.student_id as number)
  );
  const absentCandidates = [...studentById.values()].filter((s) => !assignedStudentIds.has(s.id));
  // What the student picker needs, and no more: it is sent to the browser.
  const pickerGroups: PickerGroup[] = classGroups.map((g) => ({
    classId: g.cls.id,
    className: g.cls.name,
    students: g.students.map((st) => ({ id: st.id, name: st.name })),
  }));
  const studentsWithPaper = [
    ...new Set(
      submissions.filter((s) => s.pdf_path !== null && s.student_id !== null).map((s) => s.student_id as number)
    ),
  ];
  const studentsAbsent = absentSubmissions.map((s) => s.student_id).filter((id): id is number => id !== null);

  const duplicateIds = findDuplicateSubmissionIds(submissions);

  // Marks on the teacher's uploaded sheet that still disagree with the app's.
  const sheetDifferences = listSheetDifferences(assessmentId);
  const marksSheet = getMarksSheet(assessmentId) ?? null;
  const differenceCount = new Map<number, number>();
  for (const d of sheetDifferences) {
    if (d.status !== "waiting") continue;
    differenceCount.set(d.submissionId, (differenceCount.get(d.submissionId) ?? 0) + 1);
  }

  // The "no name mask configured" warning is stamped on a submission when it is
  // uploaded. Configuring a mask afterwards goes back and masks those earlier
  // scans, so once the assessment has any mask the stored warning is stale and
  // must not be shown — it would claim, wrongly, that page 1 is unmasked. The same
  // goes once the teacher has said the papers carry no names: there is nothing to mask.
  const hasNameMask = assessment.name_masks.length > 0 || assessment.no_name_mask;
  // A warning about a question that has since been removed from the setup
  // ("Question 7 not found in scan") no longer points at anything: it is not shown.
  const questionNumbers = listQuestions(assessmentId).map((q) => q.number);
  const visibleWarnings = (warnings: string[] | null): string[] =>
    warningsForCurrentQuestions(
      hasNameMask ? warningsWithoutMissingNameMask(warnings) : warnings,
      questionNumbers
    );

  // Batch pipeline: every submission that has a student assigned and isn't absent or a duplicate.
  const batchItems: BatchItem[] = submissions
    .filter(
      (s) =>
        s.student_id !== null &&
        s.status !== "absent" &&
        s.pdf_path !== null &&
        !duplicateIds.has(s.id)
    )
    .map((s) => ({
      submissionId: s.id,
      studentName: getStudentShown(s.student_id as number)?.name ?? `Submission ${s.id}`,
      status: s.status,
      hasReport: getReport(s.id) !== undefined,
      // Sorted means both passes: mistake kinds and the core skills under them.
      hasErrorTags: hasErrorTags(s.id) && hasSkillTags(s.id),
    }));

  return (
    <div>
      <Breadcrumb
        items={[
          { label: "Assessments", href: "/assessments" },
          { label: assessment.title, href: `/assessments/${assessment.id}` },
          { label: "Submissions" },
        ]}
      />
      <h1 className="text-2xl font-semibold tracking-tight">{assessment.title}</h1>
      <AssessmentSteps assessmentId={assessmentId} />
      <p className="mt-2 text-slate-600">
        {isProject(assessment)
          ? "Upload each student's files (PDF, Word, a page downloaded from Toddle as .html, spreadsheet) — all of a student's files go on one submission — and mark absences. Hand spreadsheets in as .xlsx, not printed to PDF: the formulas are what gets checked."
          : "Upload one scanned PDF per student, assign each to a roster student, and mark absences."}
      </p>

      {assessment.programme === "DP" && (
        <p className="mt-2 text-sm text-slate-600">
          {DP_TYPE_LABEL[assessment.assessment_type ?? ""] ?? assessment.assessment_type} ·{" "}
          {listQuestions(assessmentId).reduce((sum, q) => sum + q.max_points, 0)} marks total ·{" "}
          {assessment.boundaries ? (
            `${assessment.boundaries.length} grade boundaries set`
          ) : (
            <Link href={`/assessments/${assessmentId}/setup`} className="text-amber-700 underline underline-offset-2">
              no grade boundaries yet
            </Link>
          )}
        </p>
      )}

      {/* New look only: where the class is, before the long page below. */}
      {(() => {
        const count = (...statuses: SubmissionStatus[]) =>
          submissions.filter((sub) => statuses.includes(sub.status)).length;
        const papers = submissions.length - count("absent");
        const reviewed = count("reviewed");
        return (
          <LookStats
            className="mt-6"
            stats={[
              {
                label: "Papers",
                value: String(papers),
                note: `${count("absent")} absent`,
                tone: "navy",
              },
              {
                label: "Still to mark",
                value: String(count("uploaded", "assigned", "transcribed")),
                note: "not graded yet",
                tone: "amber",
              },
              {
                label: "To review",
                value: String(count("graded")),
                note: "graded, waiting for your check",
                tone: "blue",
              },
              {
                label: "Reviewed",
                value: papers === 0 ? "–" : `${Math.round((100 * reviewed) / papers)}%`,
                note: `${reviewed} of ${papers} papers`,
                tone: "teal",
              },
            ]}
          />
        );
      })()}

      <section id="upload" className="look-panel mt-8 scroll-mt-4">
        <h2 className="text-lg font-semibold">Upload submissions</h2>
        <form
          action="/api/intake/upload"
          method="POST"
          encType="multipart/form-data"
          className="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-slate-50 p-4"
        >
          <input type="hidden" name="assessmentId" value={assessmentId} />
          <input
            type="file"
            name="files"
            accept=".pdf,.docx,.html,.htm,.xlsx,.xlsm,.csv,.png,.jpg,.jpeg,.webp,.gif"
            multiple
            required
            className="text-sm text-slate-700"
          />
          {!isProject(assessment) && (
          <label className="flex items-center gap-2 text-sm text-slate-700">
            Pages per test
            <input
              type="number"
              name="pagesPerTest"
              min={1}
              step={1}
              placeholder="—"
              className="w-20 rounded-md border border-slate-300 bg-white px-2 py-1 text-sm"
            />
          </label>
          )}
          <SubmitButton pendingLabel="Uploading and splitting… leave this page open" className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700">
            Upload batch
          </SubmitButton>
          <label className="flex w-full items-start gap-2 text-sm text-slate-700">
            <input type="checkbox" name="byName" className="mt-1" defaultChecked={isProject(assessment)} />
            <span>
              <span className="font-medium">Match files to students by name</span> — for projects handed in
              as several files (PDF, Word, a web page downloaded from Toddle, spreadsheet). Each file name must contain the student&apos;s name,
              e.g. &ldquo;Tavi Brenlow - budget.xlsx&rdquo;; all of a student&apos;s files go on one
              submission. Files that match no one are listed, to add from the student&apos;s row.
            </span>
          </label>
          <p className="w-full text-xs text-slate-500">
            Scanned the whole class into one PDF? Enter how many pages each test has, and it is split
            into one test per student in scan order. Leave it empty when each PDF is already one
            student&apos;s test. Word files and spreadsheets are read here on your Mac with names taken
            out; file names are never sent to the AI.
          </p>
        </form>
        {/* Scanning is the point of the app, but a teacher can also mark on paper and
            only type the marks in: each student then gets a paper with no file. */}
        {assessment.class_id !== null &&
          (() => {
            const without = (classGroups[0]?.students ?? []).filter((st) => !assignedStudentIds.has(st.id)).length;
            return without > 0 ? (
              <form
                action={addPaperlessAction.bind(null, assessmentId)}
                className="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-dashed border-slate-300 p-4"
              >
                <p className="min-w-0 flex-1 text-sm text-slate-700">
                  Marked this on paper and have no scans? Add the {without} student{without === 1 ? "" : "s"} with no
                  paper yet without a scan. You then type their marks under &ldquo;Your own marks&rdquo; below and set
                  their levels on each paper; the AI reads nothing for them, so reports are written from your marks alone.
                </p>
                <SubmitButton
                  pendingLabel="Adding…"
                  className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
                >
                  Add them without scans
                </SubmitButton>
              </form>
            ) : null;
          })()}
      </section>

      {/* Anchored: "no student assigned" on a review page links here. */}
      <section id="assignment" className="look-panel mt-10 scroll-mt-4">
        <h2 className="text-lg font-semibold">Assignment</h2>
        {versionLabels.length > 0 && pdfSubmissions.length > 0 && (
          <DetectVersions
            assessmentId={assessmentId}
            unset={pdfSubmissions.filter((s) => s.status !== "absent" && !paperVersions.has(s.id)).length}
          />
        )}
        {pdfSubmissions.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">No PDFs uploaded yet.</p>
        ) : (
          (() => {
            const card = (s: (typeof pdfSubmissions)[number]) => {
              const filename = path.basename(s.pdf_path);
              const isDuplicate = duplicateIds.has(s.id);
              const student = s.student_id !== null ? studentById.get(s.student_id) : undefined;
              const showReview = REVIEW_ELIGIBLE.includes(s.status) && !isDuplicate;

              return (
                <div key={s.id} id={`submission-${s.id}`} className="scroll-mt-4 rounded-md border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start gap-4">
                    {(s.page_count ?? 0) > 0 ? (
                      // The name is handwritten at the top of the first page, and it is
                      // what a paper is assigned by: the top of the page is shown wide
                      // enough to read it, and a click opens the whole page.
                      <a
                        href={`/api/pages/${s.id}/1`}
                        target="_blank"
                        rel="noreferrer"
                        title="Open the whole first page"
                        className="block h-56 w-96 max-w-full shrink-0 overflow-hidden rounded border border-slate-200 bg-white"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={`/api/pages/${s.id}/1`}
                          alt={`Top of the first page of ${filename}`}
                          className="block w-full"
                        />
                      </a>
                    ) : (
                      <div className="flex h-32 w-24 items-center justify-center rounded border border-dashed border-slate-300 px-2 text-center text-xs text-slate-500">
                        Typed files only
                      </div>
                    )}

                    <div className="flex-1 min-w-[240px]">
                      <div className="flex items-center gap-2">
                        <span className="font-medium">{filename}</span>
                        <StatusChip status={s.status} project={isProject(assessment)} />
                        <span className="ml-auto">
                          <DeleteSubmissionButton submissionId={s.id} filename={filename} />
                        </span>
                      </div>
                      <p className="mt-1 text-sm text-slate-500">
                        {s.page_count ?? "?"} page{s.page_count === 1 ? "" : "s"}
                      </p>
                      {versionLabels.length > 0 && s.status !== "absent" && (
                        <PaperVersionSelect submissionId={s.id} labels={versionLabels} current={paperVersions.get(s.id) ?? null} />
                      )}
                      <SubmissionFiles submissionId={s.id} />
                      {failedFor === s.id && failedUploads.length > 0 && (
                        <ul className="mt-2 space-y-1 rounded border border-red-200 bg-red-50 px-2 py-1.5 text-sm text-red-800">
                          {failedUploads.map((f) => (
                            <li key={f.filename}>
                              <span className="font-medium">Not added — {f.filename}:</span> {f.error}
                            </li>
                          ))}
                        </ul>
                      )}

                      {isDuplicate && student && (
                        <p className="mt-2 rounded bg-amber-50 border border-amber-200 px-2 py-1 text-sm text-amber-800">
                          Duplicate: two PDFs assigned to {student.name}. Resolve before continuing.
                        </p>
                      )}
                      {visibleWarnings(s.warnings).map((w) => {
                        const fix = warningFix(w, assessmentId, s.id);
                        return (
                          <div
                            key={w}
                            className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 rounded bg-amber-50 border border-amber-200 px-2 py-1 text-sm text-amber-800"
                          >
                            <p>
                              {w}{" "}
                              <Link href={fix.href} className="font-medium underline underline-offset-2">
                                {fix.label}
                              </Link>
                            </p>
                            {/* A paper can simply be longer than the others. Saying so clears
                                the warning, and the paper folds away with the rest. */}
                            {isPageCountWarning(w) && (
                              <form action={acceptPageCountAction.bind(null, s.id)} className="ml-auto">
                                <SubmitButton
                                  pendingLabel="Saving…"
                                  className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-sm font-medium text-amber-900 hover:bg-amber-100"
                                >
                                  It&rsquo;s fine
                                </SubmitButton>
                              </form>
                            )}
                            {!isPageCountWarning(w) && (
                              <form action={dismissWarningAction.bind(null, s.id, w)} className="ml-auto">
                                <SubmitButton
                                  pendingLabel="Dismissing…"
                                  className="rounded-md border border-amber-300 bg-white px-2.5 py-1 text-sm font-medium text-amber-900 hover:bg-amber-100"
                                >
                                  Dismiss
                                </SubmitButton>
                              </form>
                            )}
                          </div>
                        );
                      })}

                      {/* Keyed on the student so the controls start fresh after an
                          assignment: React resets a submitted form to the values it
                          was first drawn with, which showed an assigned paper as
                          unassigned until the page was reloaded. */}
                      <div key={s.student_id ?? "none"} className="mt-3">
                        {student ? (
                          <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                            <p className="py-1 text-sm text-slate-700">
                              Assigned to{" "}
                              <Link
                                href={`/students/${student.id}`}
                                className="font-semibold text-slate-900 underline-offset-2 hover:underline"
                              >
                                {student.name}
                              </Link>
                              <span className="text-slate-500"> · {student.className}</span>
                            </p>
                            <details className="group">
                              <summary className="inline-block cursor-pointer list-none rounded-md border border-slate-300 px-3 py-1 text-sm font-medium hover:bg-slate-100 group-open:bg-slate-100">
                                Change
                              </summary>
                              <div className="mt-2 flex flex-wrap items-center gap-2">
                                <StudentPicker
                                  submissionId={s.id}
                                  groups={pickerGroups}
                                  withPaper={studentsWithPaper}
                                  absent={studentsAbsent}
                                />
                                <form action={assignStudent.bind(null, s.id)}>
                                  <input type="hidden" name="studentId" value="" />
                                  <SubmitButton pendingLabel="Working…" className="rounded-md px-2 py-1 text-sm font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900">
                                    Unassign
                                  </SubmitButton>
                                </form>
                                <p className="basis-full text-xs text-slate-500">
                                  The transcript and marks stay with the paper. An approved report goes
                                  back to draft, since it was written beside the other student&apos;s data.
                                </p>
                              </div>
                            </details>
                          </div>
                        ) : (
                          <StudentPicker
                            submissionId={s.id}
                            groups={pickerGroups}
                            withPaper={studentsWithPaper}
                            absent={studentsAbsent}
                          />
                        )}
                      </div>

                      {showReview && (
                        <Link
                          href={`/submissions/${s.id}`}
                          className="mt-3 inline-block text-sm font-medium text-slate-900 underline"
                        >
                          Review →
                        </Link>
                      )}
                      {showReview && (differenceCount.get(s.id) ?? 0) > 0 && (
                        <Link
                          href={`/submissions/${s.id}`}
                          className="ml-3 inline-block rounded bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-800 hover:bg-rose-200"
                        >
                          {differenceCount.get(s.id)} differ
                          {differenceCount.get(s.id) === 1 ? "s" : ""} from your sheet
                        </Link>
                      )}

                      {assessment.programme === "DP" && showReview && (
                        <DpSubmissionPipeline submissionId={s.id} />
                      )}
                    </div>
                  </div>

                  {!isProject(assessment) && s.page_count != null && s.page_count > 0 && (
                    <ScratchPagesPanel submission={s} pageCount={s.page_count} />
                  )}
                </div>
              );
            };
            // A paper matched to its student needs nothing more here: those fold away, and
            // what still needs a hand (no student, a duplicate, a warning) stays in view.
            // A note that a name was already replaced asks for nothing, so it does not
            // keep a paper out; it still shows on the paper's card and its review page.
            const needsHand = (s: (typeof pdfSubmissions)[number]) =>
              s.student_id === null ||
              duplicateIds.has(s.id) ||
              visibleWarnings(s.warnings).some((w) => !isSettledWarning(w)) ||
              (failedFor === s.id && failedUploads.length > 0);
            const open = pdfSubmissions.filter(needsHand);
            const settled = pdfSubmissions.filter((s) => !needsHand(s));
            return (
              <div className="mt-3 space-y-4">
                {open.map(card)}
                {settled.length > 0 && (
                  <details className="rounded-md border border-slate-200">
                    <summary className="cursor-pointer px-4 py-3 text-sm font-medium text-slate-800">
                      {settled.length} paper{settled.length === 1 ? "" : "s"} matched to {settled.length === 1 ? "its student" : "their students"}
                      <span className="ml-2 font-normal text-slate-600">
                        show them, to change a student, add files or run a step on one paper
                      </span>
                    </summary>
                    <div className="space-y-4 border-t border-slate-100 p-4">{settled.map(card)}</div>
                  </details>
                )}
              </div>
            );
          })()
        )}
      </section>

      {/* Anchored: the "marked absent" notice on a review page links here, to undo it. */}
      <section id="absent" className="look-panel mt-10 scroll-mt-4">
        <h2 className="text-lg font-semibold">Absent students</h2>
        <p className="mt-1 text-sm text-slate-500">
          Students with no submission for this assessment. Marking absent excludes them from batch
          processing and outputs, but records they were absent.
        </p>

        {absentSubmissions.length > 0 && (
          <ul className="mt-3 space-y-2">
            {absentSubmissions.map((s) => {
              const student = s.student_id !== null ? studentById.get(s.student_id) : undefined;
              return (
                <li
                  key={s.id}
                  className="flex items-center justify-between rounded-md border border-slate-200 px-4 py-2"
                >
                  <span>
                    {student?.name ?? "Unknown student"}{" "}
                    <span className="text-sm text-slate-500">({student?.className})</span> — marked
                    absent
                  </span>
                  <form action={undoAbsent.bind(null, s.id)}>
                    <SubmitButton pendingLabel="Working…" className="rounded-md border border-slate-300 px-3 py-1 text-sm font-medium hover:bg-slate-100">
                      Undo
                    </SubmitButton>
                  </form>
                </li>
              );
            })}
          </ul>
        )}

        {absentCandidates.length > 0 ? (
          <ul className="mt-3 space-y-2">
            {absentCandidates.map((student) => (
              <li
                key={student.id}
                className="flex items-center justify-between rounded-md border border-slate-200 px-4 py-2"
              >
                <span>
                  {student.name} <span className="text-sm text-slate-500">({student.className})</span>
                </span>
                <span className="flex flex-wrap items-center justify-end gap-2">
                  <details className="text-sm">
                    <summary className="cursor-pointer rounded-md border border-slate-300 px-3 py-1 font-medium hover:bg-slate-100">
                      Add files
                    </summary>
                    <form
                      action="/api/intake/attach"
                      method="POST"
                      encType="multipart/form-data"
                      className="mt-2 flex flex-wrap items-center gap-2"
                    >
                      <input type="hidden" name="assessmentId" value={assessmentId} />
                      <input type="hidden" name="studentId" value={student.id} />
                      <input
                        type="file"
                        name="files"
                        multiple
                        required
                        accept=".pdf,.docx,.html,.htm,.xlsx,.xlsm,.csv,.png,.jpg,.jpeg,.webp,.gif"
                        className="text-xs"
                      />
                      <SubmitButton pendingLabel="Working…" className="rounded-md bg-slate-900 px-2 py-1 text-xs font-medium text-white hover:bg-slate-700">
                        Upload for {student.name}
                      </SubmitButton>
                    </form>
                  </details>
                  <form action={markAbsent.bind(null, assessmentId, student.id)}>
                    <SubmitButton pendingLabel="Working…" className="rounded-md border border-slate-300 px-3 py-1 text-sm font-medium hover:bg-slate-100">
                      Mark absent
                    </SubmitButton>
                  </form>
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 text-sm text-slate-500">Every roster student has a submission.</p>
        )}
      </section>

      <div id="mark" className="scroll-mt-4">
        <RunAllPipeline assessmentId={assessment.id} items={batchItems} programme={assessment.programme} project={isProject(assessment)} coreSkills={wordingFor(subjectKeyOf(assessment)).mathematics} />
      </div>

      <div id="review" className="scroll-mt-4">
      {/* The class's grades side by side, to read against her own markbook in
          one view once papers are marked — rather than opening them one by one. */}
      {(() => {
        const grades = buildGradesTable(assessment);
        if (grades.marked === 0) return null;
        return (
          <section className="mt-6">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-lg font-semibold">Grades</h2>
              <span className="text-sm text-slate-500">
                {grades.marked === grades.total
                  ? `All ${grades.total} marked`
                  : `${grades.marked} of ${grades.total} marked`}
              </span>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Every student&rsquo;s grade on this assessment, to check against your own markbook. A
              name opens that paper.
              {grades.kind === "summary" &&
                " These grades are worked out from the marks, so to change one, change the marks on the paper."}
            </p>
            <div className="mt-3">
              <GradesTable table={grades} />
            </div>
          </section>
        );
      })()}
      </div>

      {/* Checking the app's marks against your own is a tool, not a step: it is one
          click away, and opens by itself once a marks sheet is on file or a
          difference is waiting to be settled. */}
      {submissions.some((s) => s.student_id !== null && s.status !== "absent") && (
        <details
          open={Boolean(marksSheet) || sheetDifferences.length > 0 || pdfSubmissions.length === 0}
          className="mt-6 rounded-lg border border-slate-200 bg-white p-4"
        >
          <summary className="cursor-pointer text-sm font-medium text-slate-900">
            Your own marks
            <span className="ml-2 font-normal text-slate-600">
              {sheetDifferences.length > 0
                ? `${sheetDifferences.length} difference${sheetDifferences.length === 1 ? "" : "s"} to settle`
                : "type them in or upload your marks sheet, to use as the marks or to compare with the app\u2019s"}
            </span>
          </summary>
          <div className="mt-3">
      {submissions.some((s) => s.student_id !== null && s.status !== "absent") && (
        <div className="mt-4">
          <TypedMarks assessmentId={assessment.id} grid={buildTypedMarksGrid(assessment)} />
        </div>
      )}

      {submissions.some((s) => s.student_id !== null && s.status !== "absent") && (
          <MarksImport
            assessmentId={assessment.id}
            classId={assessment.class_id}
            programme={assessment.programme}
            pointsOnly={isFmTest(assessment) || assessment.programme === "DP"}
            sheet={
              marksSheet && {
                fileName: marksSheet.file_name,
                uploadedAt: marksSheet.uploaded_at,
                // Re-read now: a total fixed on a review page drops out of the list.
                summary: { ...marksSheet.summary, combinedDifferences: openCombinedDifferences(assessmentId) },
              }
            }
            differences={sheetDifferences}
          />
        )}
          </div>
        </details>
      )}

      {uploadedCount > 0 && (
        <p className="mt-4 rounded-md border border-green-200 bg-green-50 px-4 py-2 text-sm text-green-800">
          {splitPages > 0
            ? `Split into ${uploadedCount} test${uploadedCount === 1 ? "" : "s"} of ${splitPages} page${splitPages === 1 ? "" : "s"} and uploaded — assign each one to its student below.`
            : `${uploadedCount} file${uploadedCount === 1 ? "" : "s"} uploaded successfully.`}
        </p>
      )}
      {uploadNotes.length > 0 && (
        <ul className="mt-4 list-inside list-disc rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          {uploadNotes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
      {failedUploads.length > 0 && (
        <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          <p className="font-medium">{failedUploads.length} file(s) failed to upload:</p>
          <ul className="mt-1 list-inside list-disc">
            {failedUploads.map((f) => (
              <li key={f.filename}>
                <span className="font-medium">{f.filename}</span>: {f.error}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* A criterion added to the assessment after papers were graded: those papers
          get its level without their marks being graded again. Criterion A is
          arithmetic on the marks, so it is not offered here. */}
      {assessment.programme !== "DP" &&
        !isFmTest(assessment) &&
        assessment.criteria
          .filter((c) => c !== "A")
          .map((criterion) => {
            const papers = batchItems
              .filter(
                (b) =>
                  listGradings(b.submissionId).length > 0 &&
                  !listCriterionLevels(b.submissionId).some((l) => l.criterion === criterion)
              )
              .map((b) => ({ submissionId: b.submissionId, studentName: b.studentName }));
            return papers.length > 0 ? (
              <GradeAddedCriterion key={criterion} criterion={criterion} papers={papers} />
            ) : null;
          })}

      <div id="share" className="scroll-mt-4">
      {/* Whole-class exports belong here, with the class in front of you — they
          used to sit on each individual student's review page, where they read
          as if they applied only to that student. */}
      {(() => {
        const reportCount = batchItems.filter((b) => b.hasReport).length;
        const draftReports = submissions.filter((s) => {
          const r = getReport(s.id);
          return r !== undefined && r.status !== "approved";
        }).length;
        const hasMarking = submissions.some((s) => s.status === "graded" || s.status === "reviewed");
        if (!hasMarking && reportCount === 0) return null;
        return (
          <div className="mt-8 flex flex-wrap items-start gap-3 rounded-lg border border-slate-200 bg-white p-4">
            <span className="py-2 text-sm font-medium text-slate-700">Share with the class:</span>
            <details className="relative">
              <summary className="cursor-pointer list-none rounded-md border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100 [&::-webkit-details-marker]:hidden">
                Download ▾
              </summary>
              <div className="absolute left-0 top-11 z-10 flex w-80 flex-col gap-1 rounded-lg border border-slate-200 bg-white p-2 shadow-sm">
            <a
              href={`/api/export/assessment/${assessment.id}/xlsx`}
              className="rounded-md px-3 py-2 text-sm text-slate-800 hover:bg-slate-100"
            >
              Spreadsheet (Excel)
            </a>
            <a
              href={`/api/export/assessment/${assessment.id}/csv`}
              className="rounded-md px-3 py-2 text-sm text-slate-800 hover:bg-slate-100"
            >
              CSV
            </a>
            <a
              href={`/api/export/assessment/${assessment.id}/reports`}
              className="rounded-md px-3 py-2 text-sm text-slate-800 hover:bg-slate-100"
            >
              Reports (per student, .zip)
            </a>
            {reportCount > 0 && (
              <a
                href={`/api/export/assessment/${assessment.id}/toddle`}
                className="rounded-md px-3 py-2 text-sm text-slate-800 hover:bg-slate-100"
              >
                Toddle comments + levels (one document)
              </a>
            )}
            {reportCount > 0 && (
              <a
                href={`/api/export/assessment/${assessment.id}/toddle-pages`}
                className="rounded-md px-3 py-2 text-sm text-slate-800 hover:bg-slate-100"
                title="A Word document with each student's Toddle comment on its own page, without grades"
              >
                Toddle comments, one student per page (Word)
              </a>
            )}
            {reportCount > 0 && (
              <a
                href={`/api/export/assessment/${assessment.id}/practice-prompts`}
                className="rounded-md px-3 py-2 text-sm text-slate-800 hover:bg-slate-100"
                title="Every student's Ask AI for practice prompt in one document. The prompts are no longer in the Toddle comments document."
              >
                Practice prompts, all students (one document)
              </a>
            )}
              </div>
            </details>
            <span className="py-2 text-xs text-slate-600">
              {reportCount === 0
                ? "No reports generated yet"
                : `${reportCount} report${reportCount === 1 ? "" : "s"} ready`}
            </span>
            <ApproveAllReports assessmentId={assessment.id} draftCount={draftReports} />
          </div>
        );
      })()}
      {assessment.programme === "MYP" && !isProject(assessment) && (() => {
        const done = new Set(listAnnotatedSubmissionIds(assessment.id));
        const waiting = batchItems
          .filter((b) => !done.has(b.submissionId))
          .filter((b) => {
            const s = submissions.find((x) => x.id === b.submissionId);
            return s !== undefined && annotateBlock(assessment, s) === null;
          })
          .map((b) => ({ submissionId: b.submissionId, studentName: b.studentName }));
        return <AnnotateAll assessmentId={assessment.id} waiting={waiting} annotated={done.size} />;
      })()}
      </div>

    </div>
  );
}

function StatusChip({ status, project }: { status: SubmissionStatus; project: boolean }) {
  const colors: Record<SubmissionStatus, string> = {
    uploaded: "bg-slate-100 text-slate-700",
    assigned: "bg-blue-100 text-blue-800",
    transcribed: "bg-purple-100 text-purple-800",
    graded: "bg-indigo-100 text-indigo-800",
    reviewed: "bg-green-100 text-green-800",
    absent: "bg-red-100 text-red-800",
  };
  return (
    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${colors[status]}`}>
      {project && status === "transcribed" ? "Files read" : STATUS_LABEL[status]}
    </span>
  );
}

function ScratchPagesPanel({
  submission,
  pageCount,
}: {
  submission: SubmissionRow;
  pageCount: number;
}) {
  const scratchPages = new Set(submission.scratch_pages ?? []);
  const pages = Array.from({ length: pageCount }, (_, i) => i + 1);

  return (
    <details className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-3">
      <summary className="cursor-pointer text-sm font-medium text-slate-700">
        Pages ({pageCount}) — mark scratch pages
      </summary>
      <p className="mt-2 text-xs text-slate-500">
        Scratch pages are transcribed but not graded unless included.
      </p>
      <form action={saveScratchPages.bind(null, submission.id)} className="mt-3">
        <div className="flex flex-wrap gap-3">
          {pages.map((pageNum) => (
            <label
              key={pageNum}
              className="flex flex-col items-center gap-1 rounded border border-slate-200 bg-white p-2 text-xs"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={`/api/pages/${submission.id}/${pageNum}`}
                alt={`Page ${pageNum}`}
                className="h-24 w-auto object-contain"
              />
              <span>Page {pageNum}</span>
              <span className="flex items-center gap-1">
                <input
                  type="checkbox"
                  name="page"
                  value={pageNum}
                  defaultChecked={scratchPages.has(pageNum)}
                />
                Scratch
              </span>
            </label>
          ))}
        </div>
        <SubmitButton pendingLabel="Working…" className="mt-3 rounded-md border border-slate-300 px-3 py-1 text-sm font-medium hover:bg-slate-100">
          Save scratch pages
        </SubmitButton>
      </form>
    </details>
  );
}
