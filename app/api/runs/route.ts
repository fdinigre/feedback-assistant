import { NextResponse } from "next/server";
import { getAssessment, getStudentShown, getSubmission } from "@/lib/db/queries";
import { activeAssessmentRuns, assessmentRun, startAssessmentRun, stopAssessmentRun, type ClassStage } from "@/lib/runs/class-run";
import { listPaperJobs, paperJobsFor, type RunStage } from "@/lib/runs/registry";
import { currentRun as currentIaRun } from "@/lib/ia/class-run";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const STAGES: ClassStage[] = ["transcribe", "grade", "report", "errorTags", "all"];

const VERB: Record<RunStage, string> = {
  transcribe: "Transcribing",
  grade: "Grading",
  report: "Writing reports",
  errorTags: "Sorting mistakes",
};

/** What the bar at the top of every page shows: everything running now, in a sentence each. */
export type RunningSummary = { key: string; text: string; href: string };

function summaries(): RunningSummary[] {
  const out: RunningSummary[] = [];
  const classRuns = activeAssessmentRuns();
  for (const r of classRuns) {
    const done = r.items.filter((i) => i.phase !== "queued" && i.phase !== "working").length;
    out.push({
      key: `class-${r.assessmentId}`,
      text: `${r.stage === "all" ? "Reading, marking and writing reports" : VERB[r.stage]} · ${done} of ${r.items.length} · ${r.title}${r.stopRequested ? " (stopping)" : ""}`,
      href: `/assessments/${r.assessmentId}/submissions`,
    });
  }
  const inClassRun = new Set(classRuns.flatMap((r) => r.items.map((i) => i.submissionId)));
  for (const j of listPaperJobs()) {
    if (inClassRun.has(j.submissionId)) continue;
    const submission = getSubmission(j.submissionId);
    const student = submission?.student_id ? getStudentShown(submission.student_id) : undefined;
    const title = getAssessment(j.assessmentId)?.title ?? "";
    out.push({
      key: `paper-${j.submissionId}-${j.stage}`,
      text: `${VERB[j.stage].replace("Writing reports", "Writing the report")} · ${student?.name ?? "a paper"} · ${title}`,
      href: `/submissions/${j.submissionId}`,
    });
  }
  const ia = currentIaRun();
  if (ia && !ia.finishedAt) {
    const done = ia.items.filter((i) => i.state !== "waiting" && i.state !== "running").length;
    out.push({ key: "ia", text: `IA feedback · ${done} of ${ia.items.length}`, href: `/ia?classId=${ia.classId}` });
  }
  return out;
}

/**
 * GET /api/runs                      everything running now (the bar on every page)
 * GET /api/runs?assessmentId=N       that assessment's class run, running or last finished
 * GET /api/runs?submissionId=N       the steps running on that paper
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const assessmentId = Number(url.searchParams.get("assessmentId"));
  const submissionId = Number(url.searchParams.get("submissionId"));
  if (Number.isInteger(assessmentId) && assessmentId > 0) {
    return NextResponse.json({ run: assessmentRun(assessmentId) });
  }
  if (Number.isInteger(submissionId) && submissionId > 0) {
    return NextResponse.json({ stages: paperJobsFor(submissionId).map((j) => j.stage) });
  }
  return NextResponse.json({ running: summaries() });
}

/**
 * POST /api/runs  { action: "start", assessmentId, stage, submissionIds }  starts a class stage
 *                 { action: "stop", assessmentId }                         stops after the current students
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    action?: string;
    assessmentId?: number;
    stage?: string;
    submissionIds?: number[];
  } | null;
  if (!body || typeof body.assessmentId !== "number") {
    return NextResponse.json({ error: "assessmentId (number) is required." }, { status: 400 });
  }
  if (body.action === "stop") {
    stopAssessmentRun(body.assessmentId);
    return NextResponse.json({ run: assessmentRun(body.assessmentId) });
  }
  const stage = STAGES.find((s) => s === body.stage);
  const ids = Array.isArray(body.submissionIds) ? body.submissionIds.filter((n) => Number.isInteger(n)) : [];
  if (!stage) return NextResponse.json({ error: "Unknown stage." }, { status: 400 });
  const { run, error } = startAssessmentRun(body.assessmentId, stage, ids);
  if (error) return NextResponse.json({ error, run: assessmentRun(body.assessmentId) }, { status: 409 });
  return NextResponse.json({ run });
}
