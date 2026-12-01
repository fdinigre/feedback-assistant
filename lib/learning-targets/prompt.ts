import "server-only";

import { getAppSetting, getClass, listLearningTargets } from "@/lib/db/queries";
import { courseOfClass, type CourseKey } from "@/lib/learning-targets/library";
import { getForbiddenNames } from "@/lib/pipeline/guards";
import { runClaudeJson } from "@/lib/pipeline/run";
import { getSubject } from "@/lib/profiles/subjects";
import type { AssessmentRow, Grade, LearningTargetRow } from "@/lib/types";

/** The course an assessment's class follows, or null for a class the library does not cover. */
export function courseOfAssessment(assessment: Pick<AssessmentRow, "class_id">): CourseKey | null {
  return assessment.class_id ? courseOfClass(getClass(assessment.class_id)) : null;
}

/**
 * The course a new target from this assessment is filed under until the teacher
 * says otherwise. In the original teacher's database a mathematics class that
 * follows a built-in course keeps it; everywhere else it is the class's own
 * course in the teacher's words, or its subject ("Sciences (Grade 9)").
 */
export function targetCourseOfAssessment(assessment: Pick<AssessmentRow, "class_id" | "grade">): string | null {
  const cls = assessment.class_id ? getClass(assessment.class_id) : undefined;
  if (!cls) return null;
  const subject = getSubject(cls.subject);
  if (getAppSetting("builtin_target_library") === "on" && (subject?.mathematics ?? true)) {
    const builtIn = courseOfClass(cls);
    if (builtIn) return builtIn;
  }
  return `${cls.course || subject?.label || "Mathematics"} (Grade ${cls.grade})`;
}

/**
 * The library targets a paper is matched against: every library target of the
 * grade, whichever class it was first set for, so a paper common to 9E and 9STD
 * lands on the same targets. `course` is kept for callers that want to narrow.
 */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export function libraryTargets(grade: Grade, _course?: CourseKey | null): LearningTargetRow[] {
  return listLearningTargets(grade).filter((t) => t.status === "library" && t.code);
}

/** The library as a prompt block: one line per target, "code  statement", grouped by unit. */
export function libraryPromptBlock(targets: LearningTargetRow[]): string {
  const byUnit = new Map<string, LearningTargetRow[]>();
  for (const t of targets) {
    const unit = t.unit ?? "Other";
    byUnit.set(unit, [...(byUnit.get(unit) ?? []), t]);
  }
  return [...byUnit.entries()]
    .map(([unit, rows]) => `${unit}:\n${rows.map((t) => `  ${t.code}  ${t.name}`).join("\n")}`)
    .join("\n");
}

/**
 * Turns cover-page or typed target wording into library codes where one fits.
 * Exact wording and older wordings (aliases) are resolved without asking the AI;
 * the rest are matched by meaning. A wording that fits nothing comes back
 * unchanged, and becomes a proposed target the teacher approves or merges.
 */
export async function resolveTargetWordings(
  grade: Grade,
  course: CourseKey | null,
  wordings: string[]
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const targets = libraryTargets(grade, course);
  const byName = new Map(targets.map((t) => [t.name, t.code!]));
  const pending: string[] = [];
  for (const w of [...new Set(wordings.map((x) => x.trim()).filter(Boolean))]) {
    const exact = byName.get(w);
    if (exact) out.set(w, exact);
    else pending.push(w);
  }
  if (pending.length === 0 || targets.length === 0) {
    for (const w of pending) out.set(w, w);
    return out;
  }

  const prompt = `A teacher's assessment lists the learning targets below in its own words. Match each to ONE
target from the teacher's fixed list when it assesses the same skill, even if the wording differs. If it
assesses something the list does not cover, answer null; do not stretch a target to fit.

FIXED LIST (code then wording):
${libraryPromptBlock(targets)}

WORDINGS TO MATCH:
${pending.map((w, i) => `w${i + 1}  ${w}`).join("\n")}

Return ONLY strict JSON, no prose: {"matches": [{"id": "w1", "code": "<code or null>"}]}`;

  try {
    const parsed = await runClaudeJson<{ matches?: { id?: unknown; code?: unknown }[] }>({
      purpose: "learning-target-match",
      prompt,
      forbiddenNames: getForbiddenNames(),
      model: "haiku",
    });
    const codes = new Set(targets.map((t) => t.code));
    for (const m of parsed.matches ?? []) {
      const index = Number(String(m.id ?? "").replace(/^w/, "")) - 1;
      const code = typeof m.code === "string" ? m.code.trim() : "";
      if (pending[index] && codes.has(code)) out.set(pending[index], code);
    }
  } catch {
    // Matching is a convenience: on failure the wording is kept and shows as proposed.
  }
  for (const w of pending) if (!out.has(w)) out.set(w, w);
  return out;
}
