import Link from "next/link";
import { Breadcrumb } from "@/app/_components/Breadcrumb";
import { dpCourseYear } from "@/lib/assessment/course";
import { getClassesByProgramme, getIaExplorationByStudent, getLatestIaDocument, getLatestIaOutput, listIaDeadlines, listIaProgress, listStudentsShown } from "@/lib/db/queries";
import { DeadlineEditor } from "./_components/DeadlineEditor";
import { IaRoster, type RosterRow } from "./_components/IaRoster";
import { IaBatchUpload, type BatchStudent } from "./_components/IaBatchUpload";
import { IaClassFeedback, type ClassFeedbackRow } from "./_components/IaClassFeedback";
import type { IaDraftFeedback } from "@/lib/types";
import { iaSchemeForClass } from "@/lib/ia/scheme";
import { feedbackMathState } from "@/lib/ia/feedback-state";

export const dynamic = "force-dynamic";

export default async function IaPage({
  searchParams,
}: {
  searchParams: Promise<{ classId?: string }>;
}) {
  const { classId: classIdRaw } = await searchParams;
  const dpClasses = getClassesByProgramme("DP");
  const selectedClassId = classIdRaw ? Number(classIdRaw) : dpClasses[0]?.id;
  const selectedClass = dpClasses.find((c) => c.id === selectedClassId) ?? null;

  // The class's IA: the maths exploration, or another subject's from its guide.
  const scheme = iaSchemeForClass(selectedClass);
  const IA_MAX: Record<string, number> = Object.fromEntries(scheme.criteria.map((c) => [c.key, c.max]));
  const deadlines = selectedClass ? listIaDeadlines(selectedClass.id) : [];
  const deadlineMap = Object.fromEntries(deadlines.map((d) => [d.milestone, d.due_date]));

  const students = selectedClass ? listStudentsShown(selectedClass.id) : [];
  const rows: RosterRow[] = students.map((student) => {
    const exploration = getIaExplorationByStudent(student.id);
    const progress = exploration ? listIaProgress(exploration.id) : [];
    const doneMap = Object.fromEntries(progress.map((p) => [p.milestone, p.completed_at]));
    // The latest draft feedback's levels, and whether it is still current.
    const fbRow = exploration ? getLatestIaOutput(exploration.id, "draft_feedback") : undefined;
    const fb = fbRow?.content as IaDraftFeedback | undefined;
    const draft = exploration ? getLatestIaDocument(exploration.id, "draft") : undefined;
    const draftLevels =
      fb && (fb.criteria?.length ?? 0) > 0
        ? fb.criteria.map((c) => ({ criterion: c.criterion, level: c.level ?? 0, max: IA_MAX[c.criterion] ?? 0 }))
        : null;
    const levelsStale =
      !!draftLevels &&
      ((!!draft && !!fbRow && fbRow.created_at < draft.uploaded_at) || feedbackMathState(fb, fbRow?.created_at, scheme.mathematics) !== "ok");
    return { student, doneMap, topic: exploration?.topic ?? "", draftLevels, levelsStale };
  });

  const batchStudents: BatchStudent[] = students.map((student) => {
    const exploration = getIaExplorationByStudent(student.id);
    return {
      id: student.id,
      name: student.name,
      hasDraft: exploration ? !!getLatestIaDocument(exploration.id, "draft") : false,
      hasFinal: exploration ? !!getLatestIaDocument(exploration.id, "final") : false,
    };
  });

  const feedbackRows: ClassFeedbackRow[] = students.map((student) => {
    const exploration = getIaExplorationByStudent(student.id);
    const draft = exploration ? getLatestIaDocument(exploration.id, "draft") : undefined;
    const feedback = exploration ? getLatestIaOutput(exploration.id, "draft_feedback") : undefined;
    const content = feedback?.content as IaDraftFeedback | undefined;
    const math = content?.mathCheck;
    return {
      studentId: student.id,
      name: student.name,
      explorationId: exploration?.id ?? null,
      draftAt: draft?.uploaded_at ?? null,
      // A row holding only a math check is not feedback yet.
      feedbackAt: feedback && (content?.criteria?.length ?? 0) > 0 ? feedback.created_at : null,
      // Whether the latest draft has a math check (older checks carry no document id).
      mathState: feedback ? feedbackMathState(content, feedback.created_at, scheme.mathematics) : "ok",
      // A text-only check of a PDF (from before long drafts were checked page by page)
      // counts as missing, so the class button redoes it from the pages.
      // Another subject has no math check: nothing is missing.
      mathDone: !scheme.mathematics || (
        !!draft &&
        !!math &&
        (math.documentId != null ? math.documentId === draft.id : !!feedback && feedback.created_at >= draft.uploaded_at) &&
        (math.usedPageImages || !/\.pdf$/i.test(draft.original_name ?? ""))),
    };
  });

  return (
    <div className="space-y-8">
      <Breadcrumb items={[{ label: "Internal Assessment" }]} />
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Internal Assessment</h1>
        <p className="mt-2 text-slate-600">
          Track topic, draft feedback, and final marking milestones for DP classes.
        </p>
      </div>

      {dpClasses.length === 0 ? (
        <p className="rounded border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-500">
          No DP classes yet — create one from{" "}
          <Link href="/classes" className="underline">
            Classes
          </Link>
          .
        </p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2">
            {dpClasses.map((c) => (
              <Link
                key={c.id}
                href={`/ia?classId=${c.id}`}
                className={`rounded-md border px-3 py-1.5 text-sm font-medium ${
                  c.id === selectedClassId
                    ? "border-slate-900 bg-slate-900 text-white"
                    : "border-slate-300 hover:bg-slate-50"
                }`}
              >
                {c.name} — {dpCourseYear(c)}
              </Link>
            ))}
          </div>

          {selectedClass && (
            <>
              {!scheme.ready && (
                <p className="rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
                  {scheme.subjectLabel} {scheme.name.toLowerCase()}: {scheme.notReadyReason} Deadlines and uploads
                  work as usual.
                </p>
              )}
              <section>
                <h2 className="text-lg font-medium">Students ({rows.length})</h2>
                <IaRoster
                  key={rows.map((r) => r.topic).join("\u0000")}
                  rows={rows}
                  deadlineMap={deadlineMap}
                  classId={selectedClass.id}
                  {...(scheme.mathematics ? {} : { criteria: scheme.criteria, total: scheme.total })}
                />
              </section>

              <IaBatchUpload key={selectedClass.id} students={batchStudents} />

              {scheme.ready && (
                <IaClassFeedback
                  key={`fb-${selectedClass.id}`}
                  rows={feedbackRows}
                  classId={selectedClass.id}
                  mathematics={scheme.mathematics}
                />
              )}

              <section>
                <h2 className="text-lg font-medium">Class deadlines</h2>
                <DeadlineEditor classId={selectedClass.id} deadlineMap={deadlineMap} />
              </section>
            </>
          )}
        </>
      )}
    </div>
  );
}
