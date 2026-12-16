import { ClassAtl } from "./components/ClassAtl";
import { SubjectGuide } from "./components/SubjectGuide";
import { PracticePromptSetting } from "./components/PracticePromptSetting";
import { DpRulesEditor } from "./components/DpRulesEditor";
import { dpRulesFor } from "@/lib/profiles/dp-rules";
import { practicePromptOn } from "@/lib/report/gem-prompt";
import { getSubject } from "@/lib/profiles/subjects";
import { getSubjectGuide, guideYear, listSubjectGuides } from "@/lib/guides/store";
import { classGuideState } from "@/lib/guides/class-ready";
import { courseLabel } from "@/lib/assessment/course";
import Link from "next/link";
import { courseOfClass } from "@/lib/learning-targets/library";
import { notFound } from "next/navigation";
import {
  getClass,
  getClassPlan,
  getClassPlanSummary,
  getStudentDataFootprint,
  listExternalData,
  listStudentsShown,
  listStudents,
} from "@/lib/db/queries";
import type { ExternalDataSource } from "@/lib/types";
import { computeClassMasteryByUnit } from "@/lib/students/mastery";
import { computeTargetTrends } from "@/lib/targets/trends";
import { computeClassGradebook } from "@/lib/students/gradebook";
import { ClassMasteryGroups } from "./components/ClassMasteryGroups";
import { ClassChecklistMastery } from "./components/ClassChecklistMastery";
import { classChecklistLevels, classFocus } from "@/lib/students/class-target-levels";
import { GradebookTable } from "./components/GradebookTable";
import { Breadcrumb } from "@/app/_components/Breadcrumb";
import { AddStudentForm } from "./components/AddStudentForm";
import { BulkAddStudents } from "./components/BulkAddStudents";
import { RemoveStudentButton } from "./components/RemoveStudentButton";
import { YearPlanImport, type LoadedPlan } from "./components/YearPlanImport";
import { ImportExternalData } from "./components/ImportExternalData";
import { ClientCell } from "./components/ClientCell";
import { ClientsToolbar } from "./components/ClientsToolbar";
import { getClassPersonas, listStudentClients } from "@/lib/db/queries";
import { personaLibraryCandidates } from "@/lib/clients/clients";

const SOURCE_ORDER: ExternalDataSource[] = ["MAP", "CAT4", "PRIOR_GRADES", "ATL"];
const SOURCE_LABELS: Record<ExternalDataSource, string> = {
  MAP: "MAP",
  CAT4: "CAT4",
  PRIOR_GRADES: "Prior grades",
  ATL: "ATL",
};

export default async function ClassRosterPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const classId = Number(id);
  const cls = Number.isFinite(classId) ? getClass(classId) : undefined;
  if (!cls) notFound();

  const students = listStudentsShown(classId);

  // The client each student advises all year: a Financial Math class, or any class
  // whose persona library has been read.
  const classPersonas = getClassPersonas(classId);
  const showClients = /financ/i.test(cls.course ?? "") || classPersonas !== undefined;
  const clientByStudent = new Map(showClients ? listStudentClients(classId).map((c) => [c.student_id, c]) : []);
  const libraryCandidates = showClients
    ? personaLibraryCandidates(classId).map((d) => ({ id: d.id, name: d.original_name }))
    : [];

  // The year plan this class follows, if one has been loaded.
  const planReceipt = getClassPlan(classId);
  const planSummary = planReceipt ? getClassPlanSummary(classId) : null;
  const loadedPlan: LoadedPlan | null =
    planReceipt && planSummary
      ? {
          fileName: planReceipt.file_name,
          startYear: planReceipt.start_year,
          uploadedAt: planReceipt.uploaded_at,
          entries: planSummary.entries,
          lessons: planSummary.lessons,
          breaks: planSummary.breaks,
          firstDate: planSummary.firstDate,
          lastDate: planSummary.lastDate,
        }
      : null;
  const classUnitMastery = computeClassMasteryByUnit(classId);
  const aiSlChecklist = courseOfClass(cls) === "ai-sl" ? classChecklistLevels(classId) : null;
  const guideState = classGuideState(cls);
  const subjectGuide = (() => {
    const subject = getSubject(cls.subject);
    const guide = subject ? getSubjectGuide(subject.key, guideYear(subject.programme)) : undefined;
    const year = guideYear(cls.programme);
    const others = listSubjectGuides()
      .filter((g) => g.status === "confirmed" && g.year === year && g.subject !== subject?.key)
      .map((g) => ({ id: g.id, label: getSubject(g.subject)?.label ?? g.subject, fileName: g.file_name }));
    return (
      <SubjectGuide
        classId={classId}
        subjectLabel={subject?.label ?? null}
        others={others}
        guide={
          guide
            ? {
                id: guide.id,
                fileName: guide.file_name,
                confirmed: guide.status === "confirmed",
                criteria: guide.content.criteria.length,
              }
            : null
        }
      />
    );
  })();
  // The prior-knowledge targets are earlier-years maths: other subjects do not get them.
  const classIsMaths = getSubject(cls.subject)?.mathematics ?? true;
  const classPrior = classIsMaths ? computeTargetTrends({ classId, shown: true }) : null;
  const gradebook = computeClassGradebook(classId);
  const roster = students.map((student) => {
    const sources = new Set(listExternalData(student.id).map((row) => row.source));
    const missingCorrelationData = !sources.has("MAP") && !sources.has("CAT4");
    return {
      student,
      sources,
      missingCorrelationData,
      footprint: getStudentDataFootprint(student.id),
    };
  });

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <Breadcrumb items={[{ label: "Classes", href: "/classes" }, { label: cls.name }]} />
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-semibold tracking-tight">{cls.name}</h1>
          <span
            className={
              cls.programme === "DP"
                ? "rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-medium text-indigo-800"
                : "rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700"
            }
          >
            {cls.programme}
          </span>
        </div>
        <p className="text-slate-600">
          {getSubject(cls.subject)?.label ?? "Mathematics"} · {courseLabel(cls)}
        </p>
        <p className="pt-1">
          <Link
            href={`/classes/${classId}/report-comments`}
            className="inline-block rounded-md border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-800 hover:bg-slate-50"
          >
            Write report comments
          </Link>
        </p>
      </div>

      {/* Part of the class's setup: nothing is marked until its criteria are read and checked. */}
      {guideState.needed && (
        <section id="subject-guide" className="look-panel scroll-mt-4 rounded-lg border-2 border-blue-300 bg-blue-50/40 p-5">
          <h2 className="text-lg font-semibold">Finish setting up this class: its subject guide</h2>
          <p className="mt-1 text-sm text-slate-700">
            {guideState.guide
              ? "The guide has been read. Check what was found and confirm it; then the class is ready for its first assessment."
              : "Its criteria and level descriptors come from the IB guide. Upload it once; every class with this subject then uses it. Assessments can be set up once it is checked."}
          </p>
          <div className="mt-4">{subjectGuide}</div>
        </section>
      )}

      <section className="look-panel space-y-3">
        <h2 className="text-lg font-medium">Roster ({roster.length})</h2>
        {showClients && roster.length > 0 && (
          <ClientsToolbar
            classId={classId}
            candidates={libraryCandidates}
            libraryName={classPersonas?.source_name ?? null}
            personaCount={classPersonas?.personas.length ?? 0}
            students={students
              .filter((st) => clientByStudent.get(st.id)?.source !== "teacher")
              .map((st) => ({ id: st.id, name: st.name }))}
          />
        )}
        {roster.length === 0 ? (
          <p className="text-sm text-slate-500">No students yet — add them below.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-left text-slate-500">
                  <th className="py-2 pr-4 font-medium">Name</th>
                  <th className="py-2 pr-4 font-medium">Pseudonym</th>
                  {showClients && <th className="py-2 pr-4 font-medium">Client</th>}
                  <th className="py-2 pr-4 font-medium">External data</th>
                  <th className="py-2 pr-4 font-medium" />
                </tr>
              </thead>
              <tbody>
                {roster.map(({ student, sources, footprint }) => (
                  <tr key={student.id} className="border-b border-slate-100">
                    <td className="py-2 pr-4 font-medium">
                      <Link
                        href={`/students/${student.id}`}
                        className="text-slate-900 hover:text-blue-700 hover:underline"
                      >
                        {student.name}
                      </Link>
                    </td>
                    <td className="py-2 pr-4 font-mono text-xs text-slate-500">
                      {student.pseudonym}
                      {student.modified && (
                        <span className="ml-2 rounded bg-violet-100 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-violet-800">
                          modified
                        </span>
                      )}
                    </td>
                    {showClients && (
                      <td className="py-2 pr-4 align-top">
                        <ClientCell
                          studentId={student.id}
                          client={clientByStudent.get(student.id) ?? null}
                          personas={classPersonas?.personas ?? []}
                        />
                      </td>
                    )}
                    <td className="py-2 pr-4">
                      <div className="flex flex-wrap gap-1">
                        {SOURCE_ORDER.filter((source) => sources.has(source)).map((source) => (
                          <Badge key={source} label={SOURCE_LABELS[source]} />
                        ))}
                        {sources.size === 0 && <span className="text-slate-400">none</span>}
                      </div>
                    </td>
                    <td className="py-2 pr-4">
                      <RemoveStudentButton
                        studentId={student.id}
                        studentName={student.name}
                        footprint={footprint}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Adding students is done once a year; it stays one click away, and is open
          on a class that has nobody in it yet. */}
      <details open={roster.length === 0} className="rounded-lg border border-slate-200 bg-white p-5">
        <summary className="cursor-pointer text-lg font-medium">Add students</summary>
      <section className="mt-4 grid gap-8 md:grid-cols-2">
        <div className="space-y-3">
          <h2 className="text-base font-medium">Add a student</h2>
          <AddStudentForm classId={classId} />
        </div>
        <div className="space-y-3">
          <h2 className="text-base font-medium">Bulk add students</h2>
          <p className="text-sm text-slate-600">
            Paste a class list (one name per line, or a CSV with a Name column) or choose a file, then
            click <span className="font-medium">Add students</span>. Anyone already in the roster is
            skipped automatically.
          </p>
          <BulkAddStudents classId={classId} />
        </div>
      </section>
      </details>

      <section className="look-panel space-y-3">
        <h2 className="text-lg font-medium">Gradebook</h2>
        <p className="text-sm text-slate-600">
          Every student&rsquo;s grade on each graded assessment. DP shows the 1–7 grade with its
          percentage; MYP shows the criterion levels. Click a grade to open that submission.
        </p>
        <GradebookTable gradebook={gradebook} />
      </section>

      <section className="look-panel space-y-3">
        <h2 className="text-lg font-medium">Approaches to learning</h2>
        <p className="text-sm text-slate-600">
          Evidence for the one Self-Direction level you report per student, across the five skills.
        </p>
        <ClassAtl classId={classId} students={students} />
      </section>

      <section className="look-panel space-y-3">
        <h2 className="text-lg font-medium">Class learning-target mastery</h2>
        <p className="text-sm text-slate-600">
          {aiSlChecklist
            ? "Prior knowledge first, then the AI SL checklist: every student's level on each target (your own level where you set one on their page). Open a topic, then a subtopic, then a target to see who is still to secure it."
            : `${classIsMaths ? "Prior knowledge first, then each" : "Each"} unit’s own learning targets. Open a group to see its targets, weakest first.`}
        </p>
        {aiSlChecklist ? (
          <>
            {/* AI SL: prior knowledge as before, then the checklist in place of the broad unit targets. */}
            {classPrior && <ClassMasteryGroups classId={classId} prior={classPrior} units={[]} priorOnly />}
            <ClassChecklistMastery
              rows={aiSlChecklist.rows}
              focus={classFocus(aiSlChecklist.rows)}
              students={aiSlChecklist.students}
            />
          </>
        ) : (
          <ClassMasteryGroups classId={classId} prior={classPrior} units={classUnitMastery} />
        )}
      </section>

      {courseOfClass(cls) === "ai-sl" && (
        <section className="look-panel space-y-3">
          <h2 className="text-lg font-medium">AI SL learning targets checklist</h2>
          <p className="text-sm text-slate-600">
            A copy of your checklist for every student, each filled in with their level on every target (from
            the marks, or your own level where you set one on their page), the date, and past-paper questions to
            practise for the weakest targets.
          </p>
          <a
            href={`/api/export/checklist/class/${classId}`}
            className="inline-block rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
          >
            Download all checklists (.zip)
          </a>
        </section>
      )}


      <details id="reports" className="scroll-mt-4 rounded-lg border border-slate-200 bg-white p-5">
        <summary className="cursor-pointer text-lg font-medium">
          Reports
          <span className="ml-2 text-sm font-normal text-slate-600">
            Ask AI for practice: {practicePromptOn(cls) ? "on" : "off"}
          </span>
        </summary>
        <div className="mt-4">
          <PracticePromptSetting classId={classId} on={practicePromptOn(cls)} />
        </div>
      </details>

      {cls.programme === "DP" && (
        <details id="marking-rules" className="scroll-mt-4 rounded-lg border border-slate-200 bg-white p-5">
          <summary className="cursor-pointer text-lg font-medium">
            Marking rules
            <span className="ml-2 text-sm font-normal text-slate-600">
              {cls.dp_rules?.trim() ? "your own" : "starting text"}
            </span>
          </summary>
          <div className="mt-4">
            <DpRulesEditor
              classId={classId}
              rules={dpRulesFor(cls)}
              edited={Boolean(cls.dp_rules?.trim())}
              subjectLabel={getSubject(cls.subject)?.label ?? "Mathematics"}
            />
          </div>
        </details>
      )}

      {!guideState.needed && (
        <details id="subject-guide" className="scroll-mt-4 rounded-lg border border-slate-200 bg-white p-5">
          <summary className="cursor-pointer text-lg font-medium">Subject guide</summary>
          <div className="mt-4">{subjectGuide}</div>
        </details>
      )}

      <details id="year-plan" className="scroll-mt-4 rounded-lg border border-slate-200 bg-white p-5">
        <summary className="cursor-pointer text-lg font-medium">Year plan</summary>
        <div className="mt-4 space-y-3">
          <YearPlanImport classId={classId} loaded={loadedPlan} />
        </div>
      </details>

      {/* Anchored: "nothing imported" notices elsewhere link here. */}
      <details id="import" className="scroll-mt-4 rounded-lg border border-slate-200 bg-white p-5">
        <summary className="cursor-pointer text-lg font-medium">Import external data</summary>
        <div className="mt-4 space-y-3">
        <p className="text-sm text-slate-600">
          MAP, CAT4, prior year grades (A-D), and ATL. Rows are matched to the roster by name
          (unmatched rows can be mapped manually or skipped); blank rows are skipped silently.
          Re-importing replaces each student&apos;s previous record for that source — except prior
          grades, which are kept per semester: a sheet carrying a School year and a Semester sits
          beside the ones already on file instead of replacing them. Data Correlation in the report
          is skipped only when both MAP and CAT4 are missing for a student.
        </p>
        {/* Rows are matched to the roster by name, so this takes the real names
            even while names are hidden on screen. */}
        <ImportExternalData classId={classId} students={listStudents(classId)} />
        </div>
      </details>
    </div>
  );
}

function Badge({ label }: { label: string }) {
  return (
    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">
      {label} ✓
    </span>
  );
}
