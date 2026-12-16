import Link from "next/link";
import { notFound } from "next/navigation";
import { getClass, listStudentsShown, namesHidden, getStudent } from "@/lib/db/queries";
import { getSemesterReport, listSemesterReports } from "@/lib/db/semester-reports";
import { computeSemesterPicture, commentEvidence } from "@/lib/report-comments/evidence";
import { evidenceBlock } from "@/lib/report-comments/prompt";
import { previousSemester, semesterOf } from "@/lib/students/semester";
import { firstNameOf } from "@/lib/render/names";
import { Breadcrumb } from "@/app/_components/Breadcrumb";
import { CommentWriter } from "./_components/CommentWriter";
import { ClassTable, type ClassRow } from "./_components/ClassTable";
import { ImportComments } from "./_components/ImportComments";
import { AddToProfiles } from "./_components/AddToProfiles";
import { countInProfiles } from "@/lib/report-comments/to-profile";
import { isCommentModel } from "@/lib/report-comments/style";

export const dynamic = "force-dynamic";

/**
 * Semester report comments for a class, one student at a time: the criteria
 * levels (a best-fit suggestion from the semester's marking, her decision),
 * the Self-Direction rating, and a comment drafted from everything on file,
 * ready to paste into Toddle.
 */
export default async function ReportCommentsPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ student?: string; semester?: string; view?: string }>;
}) {
  const { id } = await params;
  const query = await searchParams;
  const classId = Number(id);
  const cls = Number.isFinite(classId) ? getClass(classId) : undefined;
  if (!cls) notFound();

  // This school year only: semester 1, and semester 2 once it has begun. A past
  // year's report is closed and cannot be written here.
  const current = semesterOf(new Date().toISOString().slice(0, 10));
  const semesters = current.endsWith("S2") ? [previousSemester(current), current] : [current];
  const semester = query.semester && semesters.includes(query.semester) ? query.semester : current;

  const students = listStudentsShown(classId);
  const saved = listSemesterReports(
    students.map((s) => s.id),
    semester
  );
  const entered = students.filter((s) => saved.get(s.id)?.enteredAt).length;

  const requested = Number(query.student);
  const selected =
    students.find((s) => s.id === requested) ??
    students.find((s) => !saved.get(s.id)?.enteredAt) ??
    students[0] ??
    null;
  const index = selected ? students.findIndex((s) => s.id === selected.id) : -1;
  const href = (studentId: number, sem = semester) =>
    `/classes/${classId}/report-comments?student=${studentId}&semester=${encodeURIComponent(sem)}`;

  const wholeClass = query.view === "class";
  const classHref = `/classes/${classId}/report-comments?view=class&semester=${encodeURIComponent(semester)}`;

  // The whole class on one table: her saved choices, else the suggestions.
  let table: React.ReactNode = null;
  if (wholeClass && students.length > 0) {
    const rows: ClassRow[] = students.map((s) => {
      const real = getStudent(s.id)!;
      const picture = computeSemesterPicture(s.id, semester)!;
      const report = saved.get(s.id);
      const shownName = namesHidden() ? real.pseudonym : firstNameOf(real.name);
      const levels: Record<string, number> = { ...(report?.levels ?? {}) };
      if (!report) for (const c of picture.criteria) if (c.suggestion.level != null) levels[c.letter] = c.suggestion.level;
      return {
        studentId: s.id,
        name: s.name,
        suggestions: Object.fromEntries(picture.criteria.map((c) => [c.letter, c.suggestion])),
        levels,
        grade: report?.grade ?? picture.dpGrade?.suggestion.level ?? null,
        gradeSuggestion: picture.dpGrade?.suggestion.level ?? null,
        selfDirection: report?.selfDirection ?? picture.selfDirection.decision ?? null,
        selfDirectionSuggestion: picture.selfDirection.suggestion,
        note: report?.note ?? "",
        comment: (report?.comment ?? "").split("{{NAME}}").join(shownName),
        entered: !!report?.enteredAt,
        isModel: isCommentModel(s.id, semester),
        fromSuggestions: !report,
      };
    });
    table = (
      <ClassTable
        classId={classId}
        semester={semester}
        kind={cls.programme === "DP" ? "dp" : "myp"}
        initial={rows}
        studentHref={Object.fromEntries(students.map((s) => [s.id, href(s.id)]))}
      />
    );
  }

  let writer: React.ReactNode = null;
  if (selected && !wholeClass) {
    const real = getStudent(selected.id)!;
    const picture = computeSemesterPicture(selected.id, semester)!;
    const report = getSemesterReport(selected.id, semester);
    const shownName = namesHidden() ? real.pseudonym : firstNameOf(real.name);

    // Her saved choices, else the suggestions: what a draft would be written from right now.
    const levels: Record<string, number> = { ...(report?.levels ?? {}) };
    if (!report) {
      for (const c of picture.criteria) if (c.suggestion.level != null) levels[c.letter] = c.suggestion.level;
    }
    const grade = report?.grade ?? picture.dpGrade?.suggestion.level ?? null;
    const selfDirection = report?.selfDirection ?? picture.selfDirection.decision ?? null;
    const note = report?.note ?? "";
    const preview = evidenceBlock(commentEvidence(selected.id, semester, { levels, grade, selfDirection, note }));

    writer = (
      <CommentWriter
        key={`${selected.id}-${semester}`}
        classId={classId}
        studentId={selected.id}
        semester={semester}
        shownName={shownName}
        picture={picture}
        initial={{
          levels,
          grade,
          selfDirection,
          note,
          comment: (report?.comment ?? "").split("{{NAME}}").join(shownName),
          enteredAt: report?.enteredAt ?? null,
          isModel: isCommentModel(selected.id, semester),
          fromSuggestions: !report,
        }}
        preview={preview}
        prevHref={index > 0 ? href(students[index - 1].id) : null}
        nextHref={index >= 0 && index < students.length - 1 ? href(students[index + 1].id) : null}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <Breadcrumb
          items={[
            { label: "Classes", href: "/classes" },
            { label: cls.name, href: `/classes/${classId}` },
            { label: "Report comments" },
          ]}
        />
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Report comments · {cls.name}</h1>
            <p className="mt-1 max-w-[70ch] text-sm text-slate-600">
              For each student: the semester&rsquo;s criteria levels, the Self-Direction rating and a comment to paste
              into Toddle. The AI sees no names: the student is a placeholder, and the given name goes in on this
              computer once the draft comes back.{" "}
              <Link href="/settings#report-comments" className="underline underline-offset-2">
                Change how comments are written
              </Link>
            </p>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <Link
              href={wholeClass ? (selected ? href(selected.id) : `/classes/${classId}/report-comments`) : classHref}
              className="rounded-md border border-slate-300 px-3 py-1.5 font-medium text-slate-800 hover:bg-slate-50"
            >
              {wholeClass ? "One student at a time" : "Whole class: set all, draft all"}
            </Link>
            {semesters.length === 1 && <span className="rounded-md bg-slate-100 px-3 py-1.5 font-medium text-slate-700">Semester {semester}</span>}
            {semesters.length > 1 && semesters.map((s) => (
              <Link
                key={s}
                href={wholeClass ? `/classes/${classId}/report-comments?view=class&semester=${encodeURIComponent(s)}` : selected ? href(selected.id, s) : `/classes/${classId}/report-comments?semester=${encodeURIComponent(s)}`}
                className={
                  s === semester
                    ? "rounded-md bg-slate-900 px-3 py-1.5 font-medium text-white"
                    : "rounded-md border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-50"
                }
              >
                {s}
              </Link>
            ))}
          </div>
        </div>
      </div>

      {/* In both views: comments she wrote elsewhere, matched to students on this computer. */}
      {students.length > 0 && <ImportComments classId={classId} semester={semester} />}

      {students.length === 0 ? (
        <p className="text-slate-600">This class has no students yet.</p>
      ) : wholeClass ? (
        <div className="space-y-6">
          {table}
          <div className="look-panel max-w-sm">
            <AddToProfiles
              classId={classId}
              semester={semester}
              inProfiles={countInProfiles(classId, semester)}
              total={students.length}
            />
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-[14rem_1fr]">
          <nav className="look-panel h-fit space-y-1 p-3 text-sm" aria-label="Students">
            <p className="px-2 pb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              {entered} of {students.length} entered in Toddle
            </p>
            {students.map((s) => {
              const r = saved.get(s.id);
              const mark = r?.enteredAt ? "✓" : r?.comment ? "•" : "";
              return (
                <Link
                  key={s.id}
                  href={href(s.id)}
                  aria-current={s.id === selected?.id ? "page" : undefined}
                  className={`flex items-center justify-between rounded-md px-2 py-1.5 ${
                    s.id === selected?.id ? "bg-slate-900 text-white" : "text-slate-800 hover:bg-slate-100"
                  }`}
                >
                  <span className="truncate">{s.name}</span>
                  <span
                    title={r?.enteredAt ? "Entered in Toddle" : r?.comment ? "Comment written, not entered yet" : undefined}
                    className={r?.enteredAt ? "text-emerald-500" : "text-amber-500"}
                  >
                    {mark}
                  </span>
                </Link>
              );
            })}
            <p className="px-2 pt-2 text-xs text-slate-500">• comment written · ✓ entered in Toddle</p>
            <AddToProfiles
              classId={classId}
              semester={semester}
              inProfiles={countInProfiles(classId, semester)}
              total={students.length}
            />
          </nav>
          <div>
            {selected && (
              <h2 className="mb-4 text-3xl font-semibold">
                {selected.name}
                <Link href={`/students/${selected.id}`} className="ml-3 align-middle text-sm font-normal text-slate-600 underline underline-offset-2">
                  Student page
                </Link>
              </h2>
            )}
            {writer}
          </div>
        </div>
      )}
    </div>
  );
}
