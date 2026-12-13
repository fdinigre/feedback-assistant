import Link from "next/link";

import { Breadcrumb } from "@/app/_components/Breadcrumb";
import { LookHeader } from "@/app/_components/LookHeader";
import { LOOK_PILL } from "@/lib/look";
import { classLabel } from "@/lib/assessment/course";
import {
  getClass,
  listClasses,
  listLearningTargets,
  listStudentsShown,
  getStudentShown,
} from "@/lib/db/queries";
import {
  allTargets,
  listSuggestionEvidence,
  listSuggestions,
} from "@/lib/db/skill-targets";
import { CORE_SKILL_BY_ID } from "@/lib/errors/core-skills";
import { computeTargetTrends } from "@/lib/targets/trends";
import { computeMistakeTrends } from "@/lib/students/patterns";
import { getSubject } from "@/lib/profiles/subjects";
import { MarkingQuotes } from "@/app/students/_components/CommonMistakes";
import {
  approveSuggestionAction,
  mergeSuggestionAction,
  rejectSuggestionAction,
} from "./actions";
import { MatchMistakesPanel } from "./_components/MatchMistakesPanel";
import { TargetFocusList, type FocusRow } from "./_components/TargetFocusList";

export const dynamic = "force-dynamic";

const NOTES_SHOWN = 12;

function num(value: string | string[] | undefined): number | null {
  const n = Number(Array.isArray(value) ? value[0] : value);
  return Number.isInteger(n) && n > 0 ? n : null;
}

export default async function TargetsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const params = await searchParams;
  const studentId = num(params.student);
  const student = studentId ? getStudentShown(studentId) : undefined;
  const classId = student ? student.class_id : num(params.class);
  const cls = classId ? getClass(classId) : undefined;

  const classes = listClasses();
  const students = listStudentsShown(cls?.id);

  const scopeLabel = student
    ? `${student.name}${cls ? `, ${cls.name}` : ""}`
    : cls
      ? cls.name
      : "all classes";
  // The maths targets below are earlier-years maths. Classes in other subjects get
  // their kinds of mistake across tasks instead; a scope with both shows both.
  const isMaths = (c: { subject: string | null }) => getSubject(c.subject)?.mathematics ?? true;
  const scopeClasses = cls ? [cls] : classes;
  const mathsScope = scopeClasses.some(isMaths);
  const otherClasses = scopeClasses.filter((c) => !isMaths(c));
  const otherStudentIds = student
    ? otherClasses.length > 0
      ? [student.id]
      : []
    : otherClasses.flatMap((c) => listStudentsShown(c.id).map((s) => s.id));
  const mistakeTrends = otherClasses.length > 0 ? computeMistakeTrends(otherStudentIds) : null;

  const trends = computeTargetTrends({ classId: cls?.id ?? null, studentId: student?.id ?? null, shown: true });
  const single = !!student;

  const rows: FocusRow[] = trends.rows.map((r) => ({
    id: r.id,
    statement: r.statement,
    skillName: r.skillName,
    provisional: r.provisional,
    mistakes: r.mistakes,
    tasks: r.assessmentTitles,
    lastSeen: r.lastSeen,
    activeNow: r.activeNow,
    students: r.students,
    notes: r.notes.slice(-NOTES_SHOWN).map((n) => ({
      studentName: n.studentName,
      assessmentTitle: n.assessmentTitle,
      quote: n.quote,
    })),
  }));

  const suggestions = listSuggestions("open").map((s) => {
    const evidence = listSuggestionEvidence(s.id);
    return { ...s, count: evidence.length, notes: [...new Set(evidence.map((e) => e.quote))].slice(0, 3) };
  });
  const targets = allTargets();
  const skillIds = [...new Set(targets.map((t) => t.skill))];

  const pendingTargets = listLearningTargets().filter((t) => t.status === "proposed").length;

  return (
    <div className="space-y-8">
      <LookHeader
        eyebrow={`Targets · ${scopeLabel}`}
        title={mathsScope ? "Learning targets to focus on" : "What to teach next"}
      >
        <Link href="/targets/library" className={LOOK_PILL}>
          Learning targets{pendingTargets > 0 ? ` (${pendingTargets} to approve)` : ""}
        </Link>
        <Link href="/targets/mistakes" className={LOOK_PILL}>
          Kinds of mistake
        </Link>
      </LookHeader>
      <header className="look-hide">
        <Breadcrumb
          items={[
            { label: "Targets" },
            ...(student ? [{ label: student.name }] : cls ? [{ label: cls.name }] : []),
          ]}
        />
        <h1 className="text-3xl font-semibold tracking-tight">
          {mathsScope ? "Learning targets to focus on" : "What to teach next"}
        </h1>
        {mathsScope ? (
          <p className="mt-2 max-w-[68ch] text-slate-600">
            Where marking mistakes in earlier-years maths cluster, one fixed target at a time, for a class or a
            single student. The same slip is the same target for everyone, so the counts can be followed across
            the year.
          </p>
        ) : (
          <p className="mt-2 max-w-[68ch] text-slate-600">
            The kinds of mistake that keep coming up, across every task, for a class or a single student, so
            you can see what to reteach and whether it has stopped.
          </p>
        )}
        <p className="mt-2 text-sm text-slate-600">
          The assessment learning targets each paper is marked against are on the{" "}
          <Link href="/targets/library" className="underline underline-offset-2">
            Learning targets
          </Link>{" "}
          page{pendingTargets > 0 ? ` (${pendingTargets} waiting for approval)` : ""}. The kinds of mistake lost marks are sorted
          into are on the{" "}
          <Link href="/targets/mistakes" className="underline underline-offset-2">
            Kinds of mistake
          </Link>{" "}
          page.
        </p>
      </header>

      <form method="get" className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-white p-4">
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Class</span>
          <select
            name="class"
            defaultValue={cls?.id ?? ""}
            className="w-56 rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          >
            <option value="">All classes</option>
            {classes.map((c) => (
              <option key={c.id} value={c.id}>
                {classLabel(c)}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm">
          <span className="mb-1 block font-medium text-slate-700">Student</span>
          <select
            name="student"
            defaultValue={student?.id ?? ""}
            className="w-56 rounded-md border border-slate-300 px-2 py-1.5 text-sm"
          >
            <option value="">Everyone in scope</option>
            {students.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="rounded-md bg-slate-900 px-4 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
        >
          Show
        </button>
        {(cls || student) && (
          <Link href="/targets" className="py-1.5 text-sm text-slate-600 underline underline-offset-2">
            Clear
          </Link>
        )}
        {student && (
          <Link
            href={`/students/${student.id}`}
            className="ml-auto py-1.5 text-sm text-slate-600 underline underline-offset-2"
          >
            Open {student.name}&rsquo;s page
          </Link>
        )}
      </form>

      {mistakeTrends && (
        <section className="look-panel">
          <h2 className="text-2xl font-semibold">
            {single ? "Kinds of mistake across tasks" : "Kinds of mistake across the class"}
          </h2>
          <p className="mt-1 max-w-[68ch] text-[15px] text-slate-700">
            {single
              ? `From ${student?.name}’s papers that have been through “Sort the mistakes”.`
              : `${mistakeTrends.studentsSorted} of ${otherStudentIds.length} students have at least one paper through “Sort the mistakes”.`}{" "}
            The ones still on students&rsquo; latest papers come first. Your list of kinds of mistake is on the{" "}
            <Link href="/targets/mistakes" className="underline underline-offset-2">
              Kinds of mistake
            </Link>{" "}
            page.
            {mathsScope && " Only classes in subjects other than mathematics are counted here; maths classes are below."}
          </p>
          {mistakeTrends.rows.length === 0 ? (
            <p className="mt-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
              Nothing sorted yet. Run &ldquo;Sort the mistakes&rdquo; on an assessment&rsquo;s submissions page,
              after marking.
            </p>
          ) : (
            <ul className="mt-4 grid gap-4 sm:grid-cols-2">
              {mistakeTrends.rows.map((r) => (
                <li key={r.id} className="rounded-lg border border-slate-200 bg-white p-4">
                  <p className="text-[15px] font-medium leading-snug">{r.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {single ? "" : `${r.students} student${r.students === 1 ? "" : "s"} · `}
                    {r.questions} question{r.questions === 1 ? "" : "s"} · {r.assessmentTitles.join(", ")}
                  </p>
                  {r.stillOnLatest > 0 ? (
                    <p className="mt-0.5 text-xs font-medium text-amber-700">
                      {single
                        ? "Still on the latest paper"
                        : `Still on the latest paper for ${r.stillOnLatest} student${r.stillOnLatest === 1 ? "" : "s"}`}
                    </p>
                  ) : (
                    <p className="mt-0.5 text-xs font-medium text-emerald-700">
                      {single ? "✓ Not on the latest paper" : "✓ Not on anyone\u2019s latest paper"}
                    </p>
                  )}
                  <MarkingQuotes quotes={r.quotes} />
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {mathsScope && (
      <>
      <MatchMistakesPanel remaining={trends.unmatched} />

      <section className="look-panel">
        <h2 className="text-2xl font-semibold">
          {single ? "Focus targets" : "Focus targets for the class"}
        </h2>
        <p className="mt-1 max-w-[68ch] text-[15px] text-slate-700">
          {single ? (
            <>
              From {trends.papersSorted} of {student?.name}&rsquo;s {trends.papersGraded} graded paper
              {trends.papersGraded === 1 ? "" : "s"}
              {trends.papersSorted < trends.papersGraded
                ? ` (${trends.papersGraded - trends.papersSorted} not through “Sort the mistakes” yet)`
                : ""}
              . Targets still on the latest paper come first, then the ones seen on the most tasks.
            </>
          ) : (
            <>
              {trends.studentsSorted} of {trends.studentsInScope} students in {scopeLabel} have at least one
              paper through &ldquo;Sort the mistakes&rdquo;. Targets still on students&rsquo; latest papers
              come first, then the ones affecting the most students.
            </>
          )}
        </p>
        {trends.notSorted.length > 0 && (
          <details className="mt-2 max-w-[68ch] rounded-md border border-slate-200 bg-white px-3 py-2 text-sm">
            <summary className="cursor-pointer text-slate-700">
              {trends.notSorted.length === 1
                ? "1 student is not counted yet"
                : `${trends.notSorted.length} students are not counted yet`}
            </summary>
            <ul className="mt-2 space-y-1">
              {trends.notSorted.map((s) => (
                <li key={s.id}>
                  <Link href={`/students/${s.id}`} className="underline underline-offset-2">
                    {s.name}
                  </Link>
                  <span className="text-slate-500">
                    {" "}
                    {s.unsortedTasks.length === 0 ? (
                      "· no graded paper yet"
                    ) : (
                      <>
                        · not sorted yet:{" "}
                        {s.unsortedTasks.map((t, i) => (
                          <span key={t.assessmentId}>
                            {i > 0 && ", "}
                            <Link
                              href={`/assessments/${t.assessmentId}/submissions`}
                              className="underline decoration-slate-300 underline-offset-2"
                            >
                              {t.title}
                            </Link>
                          </span>
                        ))}
                      </>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
        <div className="mt-4">
          <TargetFocusList
            // A new scope is a new list, with its own ticks.
            key={`${cls?.id ?? "all"}-${student?.id ?? "all"}`}
            rows={rows}
            single={single}
            classId={cls?.id ?? null}
            studentId={student?.id ?? null}
            scopeLabel={scopeLabel}
          />
        </div>
      </section>

      <section className="look-panel print:hidden">
        <h2 className="text-2xl font-semibold">Suggested targets</h2>
        <p className="mt-1 max-w-[68ch] text-[15px] text-slate-700">
          Mistakes in earlier-years maths that no target describes. Until you decide, they do not count in the
          trends above. Approve one to add it to the list, merge it into an existing target, or reject it.
        </p>
        {suggestions.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
            Nothing waiting. When marking turns up a slip the list does not cover, it appears here.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {suggestions.map((s) => (
              <li key={s.id} className="rounded-lg border border-slate-200 bg-white p-4">
                <p className="text-xs text-slate-500">
                  {CORE_SKILL_BY_ID.get(s.skill)?.name ?? s.skill} · {s.count} mistake
                  {s.count === 1 ? "" : "s"}
                </p>
                {s.notes.length > 0 && (
                  <ul className="mt-1 space-y-0.5">
                    {s.notes.map((n, i) => (
                      <li key={i} className="text-xs italic text-slate-600">
                        &ldquo;{n}&rdquo;
                      </li>
                    ))}
                  </ul>
                )}
                <form action={approveSuggestionAction.bind(null, s.id)} className="mt-3 flex flex-wrap gap-2">
                  <input
                    name="statement"
                    defaultValue={s.statement}
                    aria-label="Target wording"
                    className="min-w-[20rem] flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <button
                    type="submit"
                    className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
                  >
                    Approve as new target
                  </button>
                </form>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <form action={mergeSuggestionAction.bind(null, s.id)} className="flex flex-wrap gap-2">
                    <select
                      name="target"
                      defaultValue=""
                      aria-label="Merge into an existing target"
                      className="max-w-[28rem] rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                    >
                      <option value="" disabled>
                        Merge into an existing target...
                      </option>
                      {skillIds.map((skill) => (
                        <optgroup key={skill} label={CORE_SKILL_BY_ID.get(skill)?.name ?? skill}>
                          {targets
                            .filter((t) => t.skill === skill)
                            .map((t) => (
                              <option key={t.id} value={t.id}>
                                {t.statement}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                    </select>
                    <button
                      type="submit"
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-50"
                    >
                      Merge
                    </button>
                  </form>
                  <form action={rejectSuggestionAction.bind(null, s.id)}>
                    <button
                      type="submit"
                      className="rounded-md px-3 py-1.5 text-sm text-slate-600 underline underline-offset-2 hover:text-slate-900"
                    >
                      Reject
                    </button>
                  </form>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      </>
      )}
    </div>
  );
}
