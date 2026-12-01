import "server-only";

import { getStudent, hasSkillTags, listStudents, shownStudent } from "@/lib/db/queries";
import { allTargets, countUnmatchedMistakes, listMatchedMistakes } from "@/lib/db/skill-targets";
import { CORE_SKILL_BY_ID } from "@/lib/errors/core-skills";
import { listGradedSubmissions } from "@/lib/students/shared";

/** `shown`: for a screen — student codes stand in for names while names are hidden. Prompts leave it off. */
export type TrendScope = { classId?: number | null; studentId?: number | null; shown?: boolean };

export type TargetNote = {
  studentId: number;
  studentName: string;
  assessmentTitle: string;
  quote: string;
};

export type TargetTrend = {
  id: string;
  skill: string;
  skillName: string;
  statement: string;
  provisional: boolean;
  /** Mistakes matched to this target, across every sorted paper in scope. */
  mistakes: number;
  /** The tasks they showed up on, oldest first. */
  assessmentTitles: string[];
  /** The same tasks, as ids, for links. */
  assessmentIds: number[];
  /** The task it was last seen on. */
  lastSeen: string;
  students: { id: number; name: string; mistakes: number; tasks: number; activeNow: boolean }[];
  /** Students whose most recent sorted paper still shows it. */
  activeNow: number;
  /** One student only: sorted papers since it was last seen. Null across several students. */
  papersSince: number | null;
  /** The marking notes behind the count, so it can always be checked. */
  notes: TargetNote[];
};

export type TargetTrends = {
  rows: TargetTrend[];
  studentsInScope: number;
  /** Students with at least one paper through "Sort the mistakes". */
  studentsSorted: number;
  /** Graded papers in scope, and how many of them have been through "Sort the mistakes". */
  papersGraded: number;
  papersSorted: number;
  /**
   * The students in scope with no paper through "Sort the mistakes": either no
   * graded paper yet, or graded papers still waiting to be sorted (listed, with
   * links to where the sorting runs).
   */
  notSorted: { id: number; name: string; unsortedTasks: { assessmentId: number; title: string }[] }[];
  /** Mistake notes (whole database) not matched to a target yet. */
  unmatched: number;
};

/**
 * Where the mistakes cluster, one fixed target at a time. A student counts as
 * "active now" for a target when their most recent sorted paper still shows it,
 * which is the difference between a habit to work on and one that has stopped.
 * Only mistakes matched to a real target count; "other" and topic slips wait in
 * the suggestions queue or stay out.
 */
export function computeTargetTrends(scope: TrendScope = {}): TargetTrends {
  const students = (
    scope.studentId
      ? [getStudent(scope.studentId)].filter((s): s is NonNullable<typeof s> => !!s)
      : listStudents(scope.classId ?? undefined)
  ).map((s) => (scope.shown ? shownStudent(s) : s));

  const byId = new Map(allTargets().map((t) => [t.id, t]));
  type Acc = {
    mistakes: number;
    titles: string[];
    ids: number[];
    lastSeen: string;
    perStudent: Map<
      number,
      { name: string; mistakes: number; titles: Set<string>; active: boolean; lastIndex: number; sortedCount: number }
    >;
    notes: TargetNote[];
  };
  const acc = new Map<string, Acc>();
  let studentsSorted = 0;
  let papersGraded = 0;
  let papersSorted = 0;
  const notSorted: TargetTrends["notSorted"] = [];

  for (const student of students) {
    const graded = listGradedSubmissions(student.id);
    const sorted = graded.filter((g) => hasSkillTags(g.submission.id));
    papersGraded += graded.length;
    papersSorted += sorted.length;
    if (sorted.length === 0) {
      notSorted.push({
        id: student.id,
        name: student.name,
        unsortedTasks: graded.map((g) => ({ assessmentId: g.assessment.id, title: g.assessment.title })),
      });
      continue;
    }
    studentsSorted += 1;
    const latestIndex = sorted.length - 1;
    sorted.forEach(({ assessment, submission }, index) => {
      for (const m of listMatchedMistakes(submission.id)) {
        if (!byId.has(m.target)) continue;
        const entry =
          acc.get(m.target) ??
          ({ mistakes: 0, titles: [], ids: [], lastSeen: "", perStudent: new Map(), notes: [] } as Acc);
        entry.mistakes += 1;
        if (!entry.ids.includes(assessment.id)) {
          entry.ids.push(assessment.id);
          entry.titles.push(assessment.title);
        }
        entry.lastSeen = assessment.title;
        const per = entry.perStudent.get(student.id) ?? {
          name: student.name,
          mistakes: 0,
          titles: new Set<string>(),
          active: false,
          lastIndex: 0,
          sortedCount: sorted.length,
        };
        per.mistakes += 1;
        per.lastIndex = index;
        per.titles.add(assessment.title);
        if (index === latestIndex) per.active = true;
        entry.perStudent.set(student.id, per);
        if (m.quote) {
          entry.notes.push({
            studentId: student.id,
            studentName: student.name,
            assessmentTitle: assessment.title,
            quote: m.quote,
          });
        }
        acc.set(m.target, entry);
      }
    });
  }

  const rows: TargetTrend[] = [];
  for (const [id, entry] of acc) {
    const def = byId.get(id);
    if (!def) continue;
    const studentRows = [...entry.perStudent.entries()]
      .map(([sid, p]) => ({
        id: sid,
        name: p.name,
        mistakes: p.mistakes,
        tasks: p.titles.size,
        activeNow: p.active,
      }))
      .sort((a, b) => Number(b.activeNow) - Number(a.activeNow) || b.mistakes - a.mistakes || a.name.localeCompare(b.name));
    rows.push({
      id,
      skill: def.skill,
      skillName: CORE_SKILL_BY_ID.get(def.skill)?.name ?? def.skill,
      statement: def.statement,
      provisional: Boolean(def.provisional),
      mistakes: entry.mistakes,
      assessmentTitles: entry.titles,
      assessmentIds: entry.ids,
      lastSeen: entry.lastSeen,
      students: studentRows,
      activeNow: studentRows.filter((s) => s.activeNow).length,
      papersSince:
        entry.perStudent.size === 1 && students.length === 1
          ? (() => {
              const only = [...entry.perStudent.values()][0];
              return only.sortedCount - 1 - only.lastIndex;
            })()
          : null,
      notes: entry.notes,
    });
  }

  // A class is ranked by how many students it affects; one student by how many
  // tasks it has shown up on. Either way, what is still happening comes first.
  const single = students.length === 1;
  rows.sort((a, b) =>
    single
      ? Number(b.activeNow > 0) - Number(a.activeNow > 0) ||
        b.assessmentTitles.length - a.assessmentTitles.length ||
        b.mistakes - a.mistakes
      : b.activeNow - a.activeNow ||
        b.students.length - a.students.length ||
        b.mistakes - a.mistakes ||
        a.statement.localeCompare(b.statement)
  );

  return {
    rows,
    studentsInScope: students.length,
    studentsSorted,
    papersGraded,
    papersSorted,
    notSorted: notSorted.sort((a, b) => a.name.localeCompare(b.name)),
    unmatched: countUnmatchedMistakes(),
  };
}

export type FocusTarget = {
  id: string;
  statement: string;
  /** Tasks it has shown up on for this student. */
  tasks: number;
  activeNow: boolean;
};

/**
 * The few targets worth putting in front of one student: seen on more than one
 * task, or still on their latest paper. This is what the feedback comments are
 * told to build on, so a student hears about the same habit in the same words
 * each time instead of a new sentence per paper.
 */
export function computeFocusTargets(studentId: number, limit = 3): FocusTarget[] {
  return computeTargetTrends({ studentId })
    .rows.filter((r) => r.assessmentTitles.length >= 2 || r.activeNow > 0)
    .slice(0, limit)
    .map((r) => ({
      id: r.id,
      statement: r.statement,
      tasks: r.assessmentTitles.length,
      activeNow: r.activeNow > 0,
    }));
}
