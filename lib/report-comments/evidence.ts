import "server-only";

import { getClass, getReport, getStudent } from "@/lib/db/queries";
import { computeAtlHistory, computeSelfDirection } from "@/lib/atl/history";
import { computeCriterionHistory } from "@/lib/students/criterion-history";
import { computeStrandProgress } from "@/lib/students/strands";
import { computeCommonMistakes } from "@/lib/students/patterns";
import { computeNextSteps } from "@/lib/students/nextSteps";
import { computeTargetTrends } from "@/lib/targets/trends";
import { listGradedSubmissions } from "@/lib/students/shared";
import { checklistHighlights } from "@/lib/students/target-levels";
import { previousSemester, semesterOf } from "@/lib/students/semester";
import { criterionNames, getSubject } from "@/lib/profiles/subjects";
import { isCommonWord, nameParts, nameRegex } from "@/lib/pipeline/guards";
import {
  bestFitLevel,
  GRADE_DESCRIPTORS,
  mypGrade,
  readableTitle,
  type LevelPoint,
  type LevelSuggestion,
} from "@/lib/report-comments/rules";
import type { CommentEvidence } from "@/lib/report-comments/prompt";
import type { StudentRow } from "@/lib/types";

/**
 * Everything the app knows about one student's semester in one class, for the
 * report comment page: the levels on each task with a best-fit suggestion, the
 * Self-Direction evidence, and the facts the comment is written from.
 *
 * Text that reaches the AI goes through `anonymise` first: the student's code
 * and name become {{NAME}}. The privacy guard in runAi checks again before
 * anything is sent.
 */

const LETTERS = ["A", "B", "C", "D"] as const;

export type CriterionPicture = {
  letter: string;
  name: string;
  points: LevelPoint[];
  suggestion: LevelSuggestion;
  /** Last semester's level, from this app's marking or the imported grades. */
  previous: { level: number; from: string } | null;
};

export type AtlNote = { skill: string; level: string; note: string; where: string; date: string | null; source: string };

export type SemesterPicture = {
  kind: "myp" | "dp";
  criteria: CriterionPicture[];
  /** DP: the grade on each task this semester, and a best fit. */
  dpGrade: { points: LevelPoint[]; suggestion: LevelSuggestion } | null;
  selfDirection: {
    suggestion: string | null;
    used: number;
    risk: boolean;
    /** The decision saved on the student page, whatever semester it was made in. */
    decision: string | null;
    notes: AtlNote[];
  };
  /** Tasks with an approved report this semester. */
  approvedTasks: number;
  gradedTasks: number;
};

/** The student's code and name, in any form, become {{NAME}}. */
export function anonymiser(student: Pick<StudentRow, "name" | "pseudonym">): (text: string) => string {
  const names = [student.name.trim(), ...nameParts(student.name)].filter(Boolean).sort((a, b) => b.length - a.length);
  return (text: string) => {
    let out = (text ?? "").split("{{FIRSTNAME}}").join("{{NAME}}");
    if (student.pseudonym) out = out.split(student.pseudonym).join("{{NAME}}");
    // In any case, except a part that is also a word ("Will"): that only as written, so "you will" stays.
    for (const n of names) out = out.replace(nameRegex(n, isCommonWord(n) ? "g" : "gi"), "{{NAME}}");
    return out;
  };
}

function inSemester(date: string | null | undefined, semester: string): boolean {
  return !!date && semesterOf(date.slice(0, 10)) === semester;
}

export function computeSemesterPicture(studentId: number, semester: string): SemesterPicture | null {
  const student = getStudent(studentId);
  if (!student) return null;
  const cls = getClass(student.class_id);
  const names = criterionNames(cls?.subject);
  const history = computeCriterionHistory(studentId);
  const before = previousSemester(semester);

  const criteria: CriterionPicture[] = LETTERS.map((letter) => {
    const h = history.criteria.find((c) => c.criterion === letter);
    const points = (h?.points ?? [])
      .filter((p) => p.semester === semester)
      .map((p) => ({ level: p.level, title: p.assessmentTitle, provisional: p.provisional }));
    const earlier = (h?.points ?? [])
      .filter((p) => p.semester === before)
      .map((p) => ({ level: p.level, title: p.assessmentTitle, provisional: p.provisional }));
    const imported = h?.prior.filter((p) => p.period === before).pop();
    const previous =
      earlier.length > 0
        ? { level: bestFitLevel(earlier).level!, from: `${before}, from your marking` }
        : imported
          ? { level: imported.level, from: `${before}, imported` }
          : null;
    return { letter, name: names[letter], points, suggestion: bestFitLevel(points), previous };
  });

  const dpPoints: LevelPoint[] = history.otherGrades
    .filter((g) => g.semester === semester && g.grade.kind === "dp")
    .map((g) => ({ level: g.grade.kind === "dp" ? g.grade.grade : 0, title: g.assessmentTitle, provisional: false }));

  const sd = computeSelfDirection(studentId);
  const notes: AtlNote[] = computeAtlHistory(studentId).flatMap((standing) =>
    standing.observations
      .filter((o) => inSemester(o.date, semester))
      .map((o) => ({
        skill: standing.cluster,
        level: o.level,
        note: o.evidence,
        where: o.assessmentTitle,
        date: o.date,
        source: o.source,
      }))
  );
  notes.sort((a, b) => (a.date ?? "").localeCompare(b.date ?? ""));

  const graded = listGradedSubmissions(studentId).filter(({ assessment }) =>
    inSemester(assessment.date ?? assessment.created_at, semester)
  );
  const approvedTasks = graded.filter(({ submission }) => getReport(submission.id)?.status === "approved").length;

  return {
    kind: cls?.programme === "DP" ? "dp" : "myp",
    criteria,
    dpGrade: cls?.programme === "DP" ? { points: dpPoints, suggestion: bestFitLevel(dpPoints) } : null,
    selfDirection: {
      suggestion: sd.fit.level,
      used: sd.fit.used,
      risk: sd.fit.risk,
      decision: sd.decision?.level ?? null,
      notes,
    },
    approvedTasks,
    gradedTasks: graded.length,
  };
}

export type Chosen = {
  levels: Record<string, number>;
  grade: number | null;
  selfDirection: string | null;
  note: string;
};

/** The facts the comment is written from, with the student as {{NAME}} throughout. */
export function commentEvidence(studentId: number, semester: string, chosen: Chosen): CommentEvidence {
  const student = getStudent(studentId);
  if (!student) throw new Error("Student not found.");
  const cls = getClass(student.class_id);
  const picture = computeSemesterPicture(studentId, semester)!;
  const anon = anonymiser(student);

  const grade =
    picture.kind === "myp" ? (mypGrade(LETTERS.map((l) => chosen.levels[l] ?? null))?.grade ?? null) : chosen.grade;

  const tasks = listGradedSubmissions(studentId)
    .filter(({ assessment }) => inSemester(assessment.date ?? assessment.created_at, semester))
    .flatMap(({ assessment, submission }) => {
      const report = getReport(submission.id);
      if (!report || report.status !== "approved") return [];
      return [
        {
          title: readableTitle(assessment.title),
          strengths: report.sections.strengths.map(anon),
          areas: report.sections.areasForImprovement.map(anon),
        },
      ];
    });

  const strands = computeStrandProgress(studentId)
    .filter((s) => s.reachedBand || s.nextDescriptor)
    .slice(0, 8)
    .map((s) => ({
      criterion: s.criterion,
      strand: s.name,
      reached: s.reachedBand,
      next: s.nextBand && s.nextDescriptor ? `${s.nextBand}: ${anon(s.nextDescriptor)}` : null,
    }));

  // As computeFocusTargets picks them, with the tasks named so a comment can say where.
  const targets = computeTargetTrends({ studentId })
    .rows.filter((r) => r.assessmentTitles.length >= 2 || r.activeNow > 0)
    .slice(0, 3)
    .map((r) => `${r.statement} (in ${r.assessmentTitles.map(readableTitle).join(", ")}${r.activeNow > 0 ? "; still on the latest" : "; not on the latest"})`);

  const mistakes = computeCommonMistakes(studentId, 2).map(
    (m) =>
      `${m.text} (${m.questions} questions, in ${m.assessmentTitles.map(readableTitle).join(", ")}${
        m.papersSince > 0 ? `; not seen on the last ${m.papersSince} paper${m.papersSince === 1 ? "" : "s"}` : ""
      })`
  );

  // The steps as written, with the name left as the token: a stand-in "student" whose name is the token.
  const steps = computeNextSteps(studentId, { ...student, name: "{{NAME}}" });

  return {
    subject: getSubject(cls?.subject)?.label ?? "Mathematics",
    course: cls?.course ?? "",
    programme: picture.kind === "dp" ? "DP" : "MYP",
    gradeYear: cls?.grade ?? 9,
    semester,
    criteria:
      picture.kind === "myp"
        ? picture.criteria.map((c) => ({
            letter: c.letter,
            name: c.name,
            level: chosen.levels[c.letter] ?? null,
            previous: c.previous?.level ?? null,
            tasks: c.points.map((p) => readableTitle(p.title)),
          }))
        : [],
    grade,
    gradeDescriptor: grade != null ? GRADE_DESCRIPTORS[grade] ?? null : null,
    selfDirection: chosen.selfDirection,
    atl: picture.selfDirection.notes
      .filter((n) => n.source !== "student")
      .map((n) => ({ skill: n.skill, level: n.level, note: anon(n.note), where: readableTitle(n.where) })),
    tasks,
    strands,
    targets: targets.map(anon),
    // AI SL: the checklist targets secured and still to secure, so the comment can name them as skills.
    ...(() => {
      const h = checklistHighlights(studentId, 4);
      return h.secured.length || h.missed.length ? { checklistSecured: h.secured, checklistToSecure: h.missed } : {};
    })(),
    mistakes,
    stepsDone: (steps?.done ?? []).slice(-4).map((s) => anon(s.text)),
    stepsOpen: (steps?.open ?? []).slice(0, 4).map((s) => anon(s.text)),
    teacherNote: anon(chosen.note),
  };
}
