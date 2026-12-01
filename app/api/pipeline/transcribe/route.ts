import { NextResponse } from "next/server";
import { AlreadyRunningError } from "@/lib/runs/registry";
import { runStageForPaper } from "@/lib/runs/stage-jobs";
import { transcribeSubmissions } from "@/lib/pipeline/transcribe";
import { readProjects } from "@/lib/project/reading";
import { getAssessment, getSubmission } from "@/lib/db/queries";
import { isProject } from "@/lib/assessment/course";

/** A project is read file by file rather than transcribed; the stage is the same to the teacher. */
function projectSubmission(submissionId: number): boolean {
  const submission = getSubmission(submissionId);
  const assessment = submission ? getAssessment(submission.assessment_id) : undefined;
  return assessment ? isProject(assessment) : false;
}

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/pipeline/transcribe
 * Body: { submissionId: number } OR { submissionIds: number[] } (batch, sequential).
 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid JSON body" }, { status: 400 });
  }

  const { submissionId, submissionIds } = (body ?? {}) as {
    submissionId?: number;
    submissionIds?: number[];
  };

  try {
    if (Array.isArray(submissionIds)) {
      const projects = submissionIds.filter((id) => projectSubmission(id));
      const papers = submissionIds.filter((id) => !projectSubmission(id));
      const read = projects.length > 0 ? await readProjects(projects) : { results: [], errors: [] };
      const out = papers.length > 0 ? await transcribeSubmissions(papers) : { results: [], errors: [] };
      return NextResponse.json({ results: [...out.results, ...read.results], errors: [...out.errors, ...read.errors] });
    }
    if (typeof submissionId === "number") {
      return NextResponse.json(await runStageForPaper("transcribe", submissionId));
    }
    return NextResponse.json(
      { error: "provide submissionId (number) or submissionIds (number[])" },
      { status: 400 }
    );
  } catch (err) {
    if (err instanceof AlreadyRunningError) {
      return NextResponse.json({ error: err.message, alreadyRunning: true }, { status: 423 });
    }
    return NextResponse.json({ error: (err as Error).message }, { status: 500 });
  }
}
