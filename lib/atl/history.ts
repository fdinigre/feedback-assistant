import "server-only";

import { getReport, getSelfDirectionDecision, listAtlObservations, type SelfDirectionDecision } from "@/lib/db/queries";
import { listGradedSubmissions } from "@/lib/students/shared";
import {
  ATL_LEVELS,
  atlLevelIndex,
  bestFitLevel,
  isAtlCluster,
  isAtlLevel,
  type AtlCluster,
  type AtlLevel,
  type BestFit,
} from "@/lib/atl/rubric";

/**
 * Where a student sits on the Self-Direction scale, from three kinds of evidence:
 * what each approved report saw on a paper, what the teacher saw herself, and how
 * the student rates themselves.
 *
 * Only approved reports count. A draft is a thing the tool wrote that nobody has
 * agreed with yet, and this feeds a report card. A level on one observation is what
 * that moment pointed to, never a verdict: the school's rule is a best fit across
 * the evidence, never one task and never an average.
 */

export type AtlObservation = {
  /** The task, or "Your observation" / "Student's own rating". */
  assessmentTitle: string;
  date: string | null;
  level: AtlLevel;
  /** The teacher-facing note. Never shown to a student or a parent. */
  evidence: string;
  source: "paper" | "teacher" | "student";
  /** A teacher's or student's entry can be taken off again. */
  id?: number;
};

export type AtlStanding = {
  cluster: AtlCluster;
  /** Oldest first. The student's own ratings are in here too, marked by source. */
  observations: AtlObservation[];
  /** What the most recent observation (not the student's own) points to; null with only self-ratings. */
  current: AtlLevel | null;
  /** Against the one before it, where there is one. */
  trend: "up" | "down" | "same" | null;
  /** The student's latest rating of themselves. */
  self: AtlLevel | null;
};

function collect(studentId: number): { cluster: AtlCluster; obs: AtlObservation }[] {
  const out: { cluster: AtlCluster; obs: AtlObservation }[] = [];
  for (const { assessment, submission } of listGradedSubmissions(studentId)) {
    const report = getReport(submission.id);
    if (!report || report.status !== "approved") continue;
    const date = assessment.date ?? assessment.created_at?.slice(0, 10) ?? null;
    const focus = report.sections.atlFocus;
    if (focus && isAtlCluster(focus.cluster) && isAtlLevel(focus.level)) {
      out.push({ cluster: focus.cluster, obs: { assessmentTitle: assessment.title, date, level: focus.level, evidence: focus.evidence, source: "paper" } });
    }
    const sm = report.sections.atlSelfManagement;
    if (sm && isAtlLevel(sm.level) && focus?.cluster !== "Self-Management") {
      out.push({ cluster: "Self-Management", obs: { assessmentTitle: assessment.title, date, level: sm.level, evidence: sm.evidence, source: "paper" } });
    }
  }
  for (const row of listAtlObservations(studentId)) {
    if (!isAtlCluster(row.cluster) || !isAtlLevel(row.level)) continue;
    out.push({
      cluster: row.cluster,
      obs: {
        assessmentTitle: row.source === "student" ? "Student\u2019s own rating" : "Your observation",
        date: row.observed_at,
        level: row.level,
        evidence: row.note,
        source: row.source,
        id: row.id,
      },
    });
  }
  // Oldest first; an undated one keeps its place at the start.
  return out.sort((a, b) => (a.obs.date ?? "").localeCompare(b.obs.date ?? ""));
}

export function computeAtlHistory(studentId: number): AtlStanding[] {
  const byCluster = new Map<AtlCluster, AtlObservation[]>();
  for (const { cluster, obs } of collect(studentId)) {
    byCluster.set(cluster, [...(byCluster.get(cluster) ?? []), obs]);
  }
  return [...byCluster.entries()]
    .map(([cluster, observations]) => {
      const seen = observations.filter((o) => o.source !== "student");
      const current = seen[seen.length - 1]?.level ?? null;
      const previous = seen[seen.length - 2]?.level;
      const trend =
        current && previous
          ? atlLevelIndex(current) > atlLevelIndex(previous)
            ? ("up" as const)
            : atlLevelIndex(current) < atlLevelIndex(previous)
              ? ("down" as const)
              : ("same" as const)
          : null;
      const ratings = observations.filter((o) => o.source === "student");
      return { cluster, observations, current, trend, self: ratings[ratings.length - 1]?.level ?? null };
    })
    .sort((a, b) => (a.current ? atlLevelIndex(a.current) : 9) - (b.current ? atlLevelIndex(b.current) : 9));
}

export type SelfDirection = {
  /** The app's suggestion, from the fixed rule in lib/atl/rubric.ts. */
  fit: BestFit;
  /** What the teacher decided, when she has. */
  decision: SelfDirectionDecision | null;
  /** Which of the five skills have any evidence from the teacher or a paper. */
  evidenced: AtlCluster[];
};

/** The one Self-Direction indicator: the suggestion, and the teacher's decision. */
export function computeSelfDirection(studentId: number): SelfDirection {
  const evidence = collect(studentId).filter((e) => e.obs.source !== "student");
  return {
    fit: bestFitLevel(evidence.map((e) => ({ cluster: e.cluster, level: e.obs.level }))),
    decision: getSelfDirectionDecision(studentId) ?? null,
    evidenced: [...new Set(evidence.map((e) => e.cluster))],
  };
}

/** How many of the four rungs this is, for drawing the scale. */
export const ATL_SCALE_LENGTH = ATL_LEVELS.length;
