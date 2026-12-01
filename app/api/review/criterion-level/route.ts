import {
  confirmDescriptorChecks,
  getAssessment,
  getCriterionLevel,
  getSubmission,
  upsertCriterionLevel,
} from "@/lib/db/queries";

type Body = {
  submissionId: number;
  criterion: string;
  levelFinal: number | null;
};

export async function POST(request: Request) {
  const body = (await request.json()) as Partial<Body>;

  if (typeof body.submissionId !== "number" || !body.criterion) {
    return Response.json(
      { error: "submissionId and criterion are required" },
      { status: 400 }
    );
  }

  const current = getCriterionLevel(body.submissionId, body.criterion);
  if (!current) {
    // No level from the app (a paper marked by hand): the teacher's level is the level.
    const submission = getSubmission(body.submissionId);
    const assessment = submission ? getAssessment(submission.assessment_id) : undefined;
    const level = body.levelFinal;
    if (!assessment || !(assessment.criteria as string[]).includes(body.criterion)) {
      return Response.json({ error: "Criterion level not found" }, { status: 404 });
    }
    if (typeof level !== "number" || !Number.isInteger(level) || level < 0 || level > 8) {
      return Response.json({ error: "Choose a level from 0 to 8." }, { status: 400 });
    }
    const row = upsertCriterionLevel({
      submission_id: body.submissionId,
      criterion: body.criterion,
      level_proposed: level,
      level_conservative: level,
      level_final: level,
      evidence: "Set by you; the app did not judge this criterion.",
    });
    return Response.json({ criterionLevel: row });
  }

  const row = upsertCriterionLevel({
    submission_id: body.submissionId,
    criterion: body.criterion,
    level_proposed: current.level_proposed,
    level_conservative: current.level_conservative,
    level_final: body.levelFinal ?? null,
    evidence: current.evidence,
  });

  // Saving a level confirms the rubric ticks behind it that she left unchanged.
  if (row.level_final != null) confirmDescriptorChecks(body.submissionId, body.criterion);

  return Response.json({ criterionLevel: row });
}
