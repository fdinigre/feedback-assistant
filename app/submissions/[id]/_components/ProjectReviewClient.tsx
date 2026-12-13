"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type {
  AssessmentRow,
  CriterionLevelRow,
  DescriptorCheckRow,
  ProjectWorkRow,
  ReportRow,
  ReportSections,
  RubricDescriptorRow,
  SaveStatus,
  StudentRow,
  SubmissionRow,
} from "@/lib/types";
import type { SubmissionNav } from "@/lib/submissions/nav";
import type { FileTab } from "@/lib/intake/file-tabs";
import { Breadcrumb } from "@/app/_components/Breadcrumb";
import { warningFix } from "@/lib/intake/warning-fix";
import { componentTitle } from "@/lib/project/render";
import { SubmissionFilesViewer } from "./SubmissionFilesViewer";
import { CriterionLevelPanel } from "./CriterionLevelPanel";
import { ReportEditor } from "./ReportEditor";
import { MypCoverSummary } from "./CoverSummary";
import { useResumePaperRun } from "@/app/_components/useResumePaperRun";

type PipelineEndpoint = "transcribe" | "grade" | "report";

/** What a project's stage is called: the files are read, not transcribed. */
const STATUS_LABEL: Record<string, string> = {
  uploaded: "uploaded",
  assigned: "files uploaded",
  transcribed: "files read",
  graded: "graded",
  reviewed: "reviewed",
};

function buildCheckMap(rows: DescriptorCheckRow[]): Record<number, DescriptorCheckRow> {
  return Object.fromEntries(rows.map((c) => [c.descriptor_id, c]));
}
function buildLevelMap(rows: CriterionLevelRow[]): Record<string, CriterionLevelRow> {
  return Object.fromEntries(rows.map((cl) => [cl.criterion, cl]));
}

/**
 * The review page for a project: the files on the left, what was read of them
 * and the checks on the right, the criterion levels and the report below. No
 * transcript to correct — the text is the student's own, as typed.
 */
export function ProjectReviewClient({
  submission,
  assessment,
  student,
  work,
  criterionLevels,
  rubricDescriptors,
  descriptorChecks,
  report,
  nav,
  fileTabs,
}: {
  submission: SubmissionRow;
  assessment: AssessmentRow;
  student: StudentRow | null;
  work: ProjectWorkRow | null;
  criterionLevels: CriterionLevelRow[];
  rubricDescriptors: RubricDescriptorRow[];
  descriptorChecks: DescriptorCheckRow[];
  report: ReportRow | null;
  nav: SubmissionNav;
  fileTabs: FileTab[];
}) {
  const router = useRouter();
  const studentName = student?.name ?? "the student";

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || target?.isContentEditable) return;
      if (e.key === "ArrowLeft" && nav.prevId) router.push(`/submissions/${nav.prevId}`);
      else if (e.key === "ArrowRight" && nav.nextId) router.push(`/submissions/${nav.nextId}`);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [nav.prevId, nav.nextId, router]);

  const [levelMap, setLevelMap] = useState<Record<string, CriterionLevelRow>>(() => buildLevelMap(criterionLevels));
  const [checkMap, setCheckMap] = useState<Record<number, DescriptorCheckRow>>(() => buildCheckMap(descriptorChecks));
  const [sections, setSections] = useState<ReportSections | null>(report?.sections ?? null);
  const [reportStatus, setReportStatus] = useState<ReportRow["status"] | null>(report?.status ?? null);

  // Re-sync from fresh server data after router.refresh(), as the test review page does.
  const [prevLevels, setPrevLevels] = useState(criterionLevels);
  if (prevLevels !== criterionLevels) {
    setPrevLevels(criterionLevels);
    setLevelMap(buildLevelMap(criterionLevels));
  }
  const [prevChecks, setPrevChecks] = useState(descriptorChecks);
  if (prevChecks !== descriptorChecks) {
    setPrevChecks(descriptorChecks);
    setCheckMap(buildCheckMap(descriptorChecks));
  }
  const [prevReport, setPrevReport] = useState(report);
  if (prevReport !== report) {
    setPrevReport(report);
    setSections(report?.sections ?? null);
    setReportStatus(report?.status ?? null);
  }

  const [savingLevel, setSavingLevel] = useState<Record<string, boolean>>({});
  const [levelStatus, setLevelStatus] = useState<Record<string, SaveStatus | undefined>>({});
  const [savingReport, setSavingReport] = useState(false);
  const [reportSaveFailed, setReportSaveFailed] = useState(false);
  const [approving, setApproving] = useState(false);
  const [running, setRunning] = useState<PipelineEndpoint | null>(null);
  // A step still running on the server (left earlier, or from the class run) shows as running here.
  useResumePaperRun(submission.id, running, setRunning, (s) => (s === "transcribe" || s === "grade" || s === "report" ? s : null));
  const [pipelineError, setPipelineError] = useState<string | null>(null);

  function flashLevel(criterion: string) {
    setLevelStatus((s) => ({ ...s, [criterion]: { kind: "success" } }));
    setTimeout(() => {
      setLevelStatus((s) => (s[criterion]?.kind === "success" ? { ...s, [criterion]: undefined } : s));
    }, 2000);
  }

  async function toggleDescriptor(criterion: string, descriptorId: number, met: boolean) {
    const before = checkMap[descriptorId];
    setCheckMap((m) => {
      const base: DescriptorCheckRow = m[descriptorId] ?? {
        id: 0,
        submission_id: submission.id,
        descriptor_id: descriptorId,
        met_proposed: null,
        met_final: null,
        evidence: "",
        text_at_check: "",
        created_at: "",
      };
      return { ...m, [descriptorId]: { ...base, met_final: met ? 1 : 0 } };
    });
    setLevelStatus((s) => ({ ...s, [criterion]: undefined }));
    try {
      const res = await fetch("/api/review/descriptor-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissionId: submission.id, checks: [{ descriptorId, met }] }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error(json?.error ?? `Save failed (${res.status}).`);
      const rows = (json.checks ?? []) as DescriptorCheckRow[];
      setCheckMap((m) => ({ ...m, ...Object.fromEntries(rows.map((c) => [c.descriptor_id, c])) }));
      flashLevel(criterion);
    } catch (err) {
      setCheckMap((m) => {
        const next = { ...m };
        if (before) next[descriptorId] = before;
        else delete next[descriptorId];
        return next;
      });
      setLevelStatus((s) => ({ ...s, [criterion]: { kind: "error", message: (err as Error).message } }));
    }
  }

  async function saveLevel(criterion: string) {
    const row = levelMap[criterion];
    if (!row) return;
    setSavingLevel((s) => ({ ...s, [criterion]: true }));
    setLevelStatus((s) => ({ ...s, [criterion]: undefined }));
    try {
      const res = await fetch("/api/review/criterion-level", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          submissionId: submission.id,
          criterion,
          levelFinal: row.level_final ?? row.level_conservative,
        }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) throw new Error((json && (json.error as string)) ?? `Save failed (${res.status}).`);
      setLevelMap((m) => ({ ...m, [criterion]: json.criterionLevel }));
      flashLevel(criterion);
    } catch (err) {
      setLevelStatus((s) => ({ ...s, [criterion]: { kind: "error", message: (err as Error).message } }));
    } finally {
      setSavingLevel((s) => ({ ...s, [criterion]: false }));
    }
  }

  async function saveReport() {
    if (!sections) return;
    setSavingReport(true);
    setReportSaveFailed(false);
    try {
      const res = await fetch("/api/review/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissionId: submission.id, sections }),
      });
      if (res.ok) {
        const json = await res.json();
        setSections(json.report.sections);
        setReportStatus(json.report.status);
      } else {
        setReportSaveFailed(true);
        setPipelineError("The report could not be saved, so nothing was changed. Try again.");
      }
    } finally {
      setSavingReport(false);
    }
  }

  async function approveReport() {
    setApproving(true);
    try {
      const res = await fetch("/api/review/report/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissionId: submission.id, sections }),
      });
      if (res.ok) {
        const json = await res.json();
        setSections(json.report.sections);
        setReportStatus(json.report.status);
        router.refresh();
      }
    } finally {
      setApproving(false);
    }
  }

  async function runPipeline(endpoint: PipelineEndpoint) {
    setRunning(endpoint);
    setPipelineError(null);
    try {
      const res = await fetch(`/api/pipeline/${endpoint}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ submissionId: submission.id }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => null);
        setPipelineError((json && (json.error as string)) ?? `Failed to run ${endpoint} (${res.status}).`);
        return;
      }
      router.refresh();
    } catch {
      setPipelineError(`Could not reach the ${endpoint} pipeline endpoint.`);
    } finally {
      setRunning(null);
    }
  }

  const checks = work?.checks ?? null;

  return (
    <div>
      <Breadcrumb
        items={[
          { label: assessment.title, href: `/assessments/${assessment.id}` },
          { label: "Submissions", href: `/assessments/${assessment.id}/submissions` },
          { label: student ? student.name : "Unassigned submission" },
        ]}
      />

      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-4 py-2.5">
        <NavLink href={nav.prevId ? `/submissions/${nav.prevId}` : undefined}>← Previous</NavLink>
        {nav.position && nav.total > 0 && (
          <span className="text-sm text-slate-500">
            {nav.position} of {nav.total}
          </span>
        )}
        <NavLink href={nav.nextId ? `/submissions/${nav.nextId}` : undefined}>Next →</NavLink>
        <span className="hidden text-xs text-slate-400 sm:inline">← → to navigate</span>
      </div>

      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            {assessment.title} — {student ? student.name : "Unassigned submission"}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Status:{" "}
            <span className="font-medium text-slate-700">{STATUS_LABEL[submission.status] ?? submission.status}</span>
            {student && (
              <>
                {" · "}
                <a href={`/students/${student.id}/dossier`} className="underline hover:text-slate-900">
                  View dossier
                </a>
              </>
            )}
          </p>
          {!student && (
            <p className="mt-1 text-sm text-amber-700">
              No student assigned —{" "}
              <Link href={`/assessments/${assessment.id}/submissions#assignment`} className="font-medium underline underline-offset-2">
                assign one on the submissions page
              </Link>
              .
            </p>
          )}
          {submission.warnings && submission.warnings.length > 0 && (
            <ul className="mt-2 space-y-1">
              {submission.warnings.map((w, i) => {
                const fix = warningFix(w, assessment.id, submission.id);
                return (
                  <li key={i} className="rounded bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">
                    {w}
                    {!fix.onPaper && !w.startsWith("Project:") && (
                      <>
                        {" "}
                        <Link href={fix.href} className="underline underline-offset-2">
                          {fix.label}
                        </Link>
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        {report && (
          <a
            href={`/api/export/submission/${submission.id}/report`}
            className="shrink-0 rounded-md border border-slate-300 px-3 py-2 text-sm font-medium hover:bg-slate-100"
          >
            Download this report
          </a>
        )}
        <a href={`/assessments/${assessment.id}/submissions`} className="shrink-0 text-sm text-slate-600 underline hover:text-slate-900">
          Class exports →
        </a>
      </div>

      <p className="mb-2 text-sm text-slate-700">
        {!student
          ? "Next: assign these files to a student on the papers page. They cannot be read until they have one."
          : !work
          ? "Next: have the app read this student's files."
          : criterionLevels.length === 0
            ? "Next: check what was read below, then have the app judge it against the criteria."
            : !sections
              ? "Next: check the levels below, then have the app write the report."
              : reportStatus === "approved"
                ? "This project is approved. The buttons here run a step again."
                : "Next: check the levels and the report below, then approve at the bottom. The buttons here run a step again."}
      </p>
      <div className="mb-6 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <button
          type="button"
          onClick={() => runPipeline("transcribe")}
          disabled={running !== null}
          className={(!work ? "transcribe" : criterionLevels.length === 0 ? "grade" : !sections ? "report" : null) === "transcribe" ? "rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50" : "rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"}
        >
          {running === "transcribe" ? "Reading…" : "Read the files"}
        </button>
        <button
          type="button"
          onClick={() => runPipeline("grade")}
          disabled={running !== null || !work}
          title={work ? undefined : "Read the files first."}
          className={(!work ? "transcribe" : criterionLevels.length === 0 ? "grade" : !sections ? "report" : null) === "grade" ? "rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50" : "rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"}
        >
          {running === "grade" ? "Grading…" : "Run grading"}
        </button>
        <button
          type="button"
          onClick={() => runPipeline("report")}
          disabled={running !== null || criterionLevels.length === 0}
          title={criterionLevels.length === 0 ? "Grade first." : undefined}
          className={(!work ? "transcribe" : criterionLevels.length === 0 ? "grade" : !sections ? "report" : null) === "report" ? "rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50" : "rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"}
        >
          {running === "report" ? "Generating…" : "Generate report"}
        </button>
        <span className="text-xs text-slate-500">
          Reading is one look at the pages for charts; nothing is retyped. Grading is one judgement per criterion.
        </span>
      </div>

      {pipelineError && (
        <div className="mb-6 rounded border border-rose-300 bg-rose-50 p-3 text-sm text-rose-800">{pipelineError}</div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:h-[calc(100vh-9rem)] lg:min-h-[34rem] lg:grid-cols-2">
        <div className="look-pane flex min-h-0 flex-col">
          <h2 className="mb-2 shrink-0 text-lg font-semibold tracking-tight">The files</h2>
          <SubmissionFilesViewer
            submissionId={submission.id}
            pageCount={submission.page_count}
            scratchPages={submission.scratch_pages}
            tabs={fileTabs}
          />
        </div>

        <div className="look-pane flex min-h-0 min-w-0 flex-col">
          <h2 className="mb-2 shrink-0 text-lg font-semibold tracking-tight">What the grader reads</h2>
          <div className="min-h-0 flex-1 overflow-y-auto pr-1">
            {!work ? (
              <p className="rounded border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-500">
                The files have not been read yet. &ldquo;Read the files&rdquo; reads each one as typed
                and describes its charts; the grader then sees exactly this.
              </p>
            ) : (
              <div className="space-y-3">
                {work.reading.notes.length > 0 && (
                  <ul className="rounded border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    {work.reading.notes.map((n, i) => (
                      <li key={i}>{n}</li>
                    ))}
                  </ul>
                )}
                {work.reading.components.map((c) => (
                  <details key={c.index} className="rounded border border-slate-200 bg-white" open={c.kind !== "sheet"}>
                    <summary className="cursor-pointer px-3 py-2 text-sm font-medium text-slate-800">
                      {componentTitle(c)}
                      <span className="ml-2 text-xs font-normal text-slate-500">{c.fileName}</span>
                    </summary>
                    <div className="divide-y divide-slate-100 border-t border-slate-100">
                      {c.sections.map((s, i) => (
                        <div key={i} className="px-3 py-2">
                          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                            {s.label}
                            {s.fragment && (
                              <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium normal-case text-slate-600">
                                export fragment — ignored
                              </span>
                            )}
                          </p>
                          {!s.fragment && s.text && (
                            <pre className="mt-1 whitespace-pre-wrap break-words font-sans text-sm text-slate-800">{s.text}</pre>
                          )}
                          {(s.figures ?? []).map((f, j) => (
                            <p key={j} className="mt-1 rounded bg-sky-50 px-2 py-1 text-xs text-sky-900">
                              {s.fragment ? "" : "Figure: "}
                              {f}
                            </p>
                          ))}
                        </div>
                      ))}
                    </div>
                  </details>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {checks && (
        <div className="mt-8">
          <h2 className="mb-3 text-lg font-semibold tracking-tight">The mathematics, checked</h2>
          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-semibold text-slate-900">From the student&apos;s own inputs</h3>
              <p className="mt-1 text-xs text-slate-500">
                There is no answer key: the Criterion A reader recomputed the headline figures from the
                inputs the student states and checked the documents agree with each other.
              </p>
              {checks.mathSummary && <p className="mt-2 text-sm text-slate-800">{checks.mathSummary}</p>}
              {checks.mathFindings.length === 0 ? (
                <p className="mt-2 text-sm text-emerald-700">No slips found.</p>
              ) : (
                <ul className="mt-2 space-y-1.5">
                  {checks.mathFindings.map((f, i) => (
                    <li key={i} className="text-sm text-slate-800">
                      <span
                        className={`mr-2 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                          f.severity === "major" ? "bg-rose-100 text-rose-800" : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {f.severity}
                      </span>
                      <span className="font-medium">{f.where}:</span> {f.issue}
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div className="rounded-lg border border-slate-200 bg-white p-4">
              <h3 className="text-sm font-semibold text-slate-900">Spreadsheet audit</h3>
              <p className="mt-1 text-xs text-slate-500">
                Mechanical, no AI: live formulas, hard-coded cells, the Teacher Key, and whether the
                numbers the memo quotes come from a cell.
              </p>
              {!checks.audit ? (
                <p className="mt-2 text-sm text-slate-500">Not run (Criterion A is not assessed).</p>
              ) : (
                <div className="mt-2 space-y-2 text-sm text-slate-800">
                  {checks.audit.notes.map((n, i) => (
                    <p key={i} className="text-xs text-slate-600">
                      {n}
                    </p>
                  ))}
                  {checks.audit.sheets.map((s) => (
                    <p key={s.name}>
                      <span className="font-medium">{s.name}</span>: {s.formulaCells} formula cells, {s.constantCells} typed numbers
                    </p>
                  ))}
                  {checks.audit.items.length > 0 && (
                    <ul className="space-y-1">
                      {checks.audit.items.map((item, i) => (
                        <li key={i}>
                          <span
                            className={`mr-2 rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                              item.kind === "hard-coded"
                                ? "bg-rose-100 text-rose-800"
                                : item.kind === "error"
                                  ? "bg-rose-100 text-rose-800"
                                  : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {item.kind}
                          </span>
                          <span className="font-mono text-xs">
                            {item.sheet}!{item.cell}
                          </span>{" "}
                          {item.detail}
                        </li>
                      ))}
                    </ul>
                  )}
                  {checks.audit.untracedNumbers.length > 0 ? (
                    <p>
                      <span className="font-medium">Numbers in the documents that no cell shows:</span>{" "}
                      {checks.audit.untracedNumbers.join(", ")}
                    </p>
                  ) : checks.audit.sheets.length > 0 ? (
                    <p className="text-emerald-700">Every number the documents quote appears in a cell.</p>
                  ) : null}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <div className="mt-8">
        <h2 className="mb-3 text-lg font-semibold tracking-tight">Criterion levels</h2>
        <CriterionLevelPanel
          assessmentType="project"
          levels={Object.values(levelMap)}
          descriptors={rubricDescriptors}
          checkByDescriptorId={checkMap}
          onToggleDescriptor={toggleDescriptor}
          saving={savingLevel}
          statuses={levelStatus}
          onLevelFinalChange={(criterion, value) =>
            setLevelMap((m) => ({ ...m, [criterion]: { ...m[criterion], level_final: value } }))
          }
          onSave={saveLevel}
        />
      </div>

      <div className="mt-6">
        {sections ? (
          <ReportEditor
            sections={sections}
            onChange={setSections}
            onSave={saveReport}
            saving={savingReport}
            saveFailed={reportSaveFailed}
            onApprove={approveReport}
            approving={approving}
            status={reportStatus}
            outputs={{
              studentName,
              classId: student?.class_id ?? null,
              pseudonym: student?.pseudonym,
              summary: (
                <MypCoverSummary
                  assessmentType="project"
                  questions={[]}
                  gradingByQuestionId={new Map()}
                  criterionLevels={Object.values(levelMap)}
                />
              ),
            }}
          />
        ) : (
          <p className="rounded border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-500">
            {'No report yet. Run "Generate report" once the files are read and graded.'}
          </p>
        )}
      </div>

    </div>
  );
}

function NavLink({ href, children }: { href?: string | null; children: React.ReactNode }) {
  if (!href) {
    return (
      <span className="cursor-not-allowed rounded-md border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-300">
        {children}
      </span>
    );
  }
  return (
    <Link href={href} className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100">
      {children}
    </Link>
  );
}
