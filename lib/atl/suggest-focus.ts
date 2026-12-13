import "server-only";
import { getAssessment, getLearningTarget, listQuestions, listRubricDescriptors, listTaskDocuments } from "@/lib/db/queries";
import { runClaudeJson } from "@/lib/pipeline/run";
import { ATL_CLUSTERS, ATL_RUBRIC, isAtlCluster } from "@/lib/atl/rubric";

/**
 * Which ATL skill a task foregrounds best, from the task itself: its title, criteria,
 * learning targets, rubric descriptors and task documents. No student, no paper and
 * no name is in the call. A suggestion only: the teacher chooses.
 */
export async function suggestAtlFocus(assessmentId: number): Promise<{ cluster: string; where: string; why: string }> {
  const assessment = getAssessment(assessmentId);
  if (!assessment) throw new Error("Assessment not found.");
  const targets = [
    ...new Set(
      listQuestions(assessmentId)
        .map((q) => (q.learning_target_id ? getLearningTarget(q.learning_target_id)?.name : null))
        .filter((t): t is string => !!t)
    ),
  ];
  const descriptors = listRubricDescriptors(assessmentId).map((d) => `${d.criterion}: ${d.text}`);
  const documents = listTaskDocuments(assessmentId)
    .map((d) => d.text)
    .join("\n")
    .slice(0, 6000);
  const skills = ATL_RUBRIC.map(
    (s) => `- ${s.cluster}: ${s.scope}${s.evidencedByWrittenWork ? "" : " (cannot be seen on a marked paper: it would need the teacher's own observation)"}`
  ).join("\n");

  const raw = await runClaudeJson<{ cluster?: unknown; where?: unknown; why?: unknown }>({
    purpose: "atl-suggest",
    forbiddenNames: [],
    prompt: `A teacher is setting up an assessment and wants ONE approach-to-learning (ATL) skill to foreground in it:
the skill this particular task gives the best evidence for. Choose from the school's five:
${skills}

THE TASK
Title: ${assessment.title}
Criteria assessed: ${(assessment.criteria ?? []).join(", ") || "(points only)"}
Learning targets: ${targets.join("; ") || "(none listed)"}
Rubric descriptors:
${descriptors.join("\n") || "(none)"}
Task documents (may be cut short):
${documents || "(none uploaded)"}

Prefer a skill a marked paper can show unless the task is plainly a research or group task. Self-Management is
recorded on every task anyway, so choose it only when nothing else fits.
"where": the parts of the task where the skill would show, in a few words (for example "the justification in the
last two questions"). "why": one sentence for the teacher.

Return ONLY strict JSON: { "cluster": "<${ATL_CLUSTERS.join(" | ")}>", "where": "<string>", "why": "<string>" }
No prose, no code fences.`,
  });
  if (!isAtlCluster(raw.cluster)) throw new Error("The suggestion named no skill on the school's list. Choose one yourself.");
  return { cluster: raw.cluster, where: String(raw.where ?? "").trim().slice(0, 300), why: String(raw.why ?? "").trim().slice(0, 400) };
}
