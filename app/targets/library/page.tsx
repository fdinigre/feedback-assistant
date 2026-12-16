import { SubmitButton } from "@/app/_components/SubmitButton";
import Link from "next/link";

import { Breadcrumb } from "@/app/_components/Breadcrumb";
import { getAppSetting, listLearningTargetAliases, listLearningTargetUsage, type LearningTargetUsage } from "@/lib/db/queries";
import { COURSES, courseName, isLibraryCode } from "@/lib/learning-targets/library";
import { AI_SL_CHECKLIST, AI_SL_FEEDS } from "@/lib/learning-targets/ai-sl-checklist";

const CHECKLIST_BY_CODE = new Map(AI_SL_CHECKLIST.map((r) => [r.code, r]));
import { approveLearningTargetAction, mergeLearningTargetAction, removeLearningTargetAction } from "./actions";

export const dynamic = "force-dynamic";

function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/**
 * The fixed list of assessment learning targets, by course and unit: one wording
 * per skill, so every paper that tests it is counted together. New wording from a
 * paper waits at the top until it is approved into the list or merged into a
 * target already on it.
 */
export default async function LearningTargetLibraryPage() {
  const all = listLearningTargetUsage();
  const aliases = listLearningTargetAliases();
  const proposed = all.filter((t) => t.status === "proposed");
  const library = all.filter((t) => t.status === "library");

  const unitsByCourse = new Map<string, Map<string, LearningTargetUsage[]>>();
  for (const t of library) {
    const course = t.course ?? "other";
    const units = unitsByCourse.get(course) ?? new Map<string, LearningTargetUsage[]>();
    const unit = t.unit ?? "No unit";
    units.set(unit, [...(units.get(unit) ?? []), t]);
    unitsByCourse.set(course, units);
  }
  const courseLabel = (key: string) => (key === "other" ? "No course" : courseName(key));
  // The original teacher's database carries the built-in list and its three courses.
  const builtIn = getAppSetting("builtin_target_library") === "on";

  return (
    <div className="space-y-10">
      <div>
        <Breadcrumb items={[{ href: "/targets", label: "Targets" }, { label: "Learning targets" }]} />
        <h1 className="mt-2 text-3xl font-semibold">Learning targets</h1>
        <p className="mt-2 max-w-[68ch] text-[15px] text-slate-700">
          One wording per learning target, by course and unit, so every paper that tests a skill is counted
          together in mastery. When a paper is set up, each question is matched to this list. Wording that fits
          nothing waits here for you to approve or merge.
        </p>
      </div>

      <section className="look-panel">
        <h2 className="text-2xl font-semibold">Waiting for approval</h2>
        {proposed.length === 0 ? (
          <p className="mt-3 rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
            Nothing waiting. Every question is on a target from the list.
          </p>
        ) : (
          <ul className="mt-4 space-y-3">
            {proposed.map((t) => {
              const sameGrade = library.filter((l) => l.grade === t.grade);
              // Courses to offer: the ones this grade's targets are already under, and the built-in ones.
              const courses = [
                ...new Set([
                  ...(builtIn ? COURSES.filter((c) => c.grade === t.grade).map((c) => c.label) : []),
                  ...sameGrade.map((l) => courseName(l.course)).filter(Boolean),
                ]),
              ];
              return (
                <li key={t.id} className="rounded-lg border border-amber-200 bg-white p-4">
                  <p className="text-[15px] font-medium">{t.name}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Grade {t.grade} · {plural(t.questions, "question")}
                    {t.assessments.length > 0 && ` · ${t.assessments.join(", ")}`}
                  </p>
                  <form
                    action={approveLearningTargetAction.bind(null, t.id)}
                    className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,14rem)_auto]"
                  >
                    <input
                      name="name"
                      defaultValue={t.name}
                      aria-label="Target wording"
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                    />
                    <input
                      name="course"
                      list={`courses-${t.id}`}
                      placeholder="Course"
                      defaultValue={courseName(t.course) || courses[0] || ""}
                      aria-label="Course"
                      required
                      className="w-44 rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                    />
                    <datalist id={`courses-${t.id}`}>
                      {courses.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                    <input
                      name="unit"
                      list={`units-${t.id}`}
                      placeholder="Unit"
                      defaultValue={t.unit ?? ""}
                      aria-label="Unit"
                      required
                      className="rounded-md border border-slate-300 px-3 py-1.5 text-sm"
                    />
                    <datalist id={`units-${t.id}`}>
                      {[...new Set(sameGrade.map((l) => l.unit).filter(Boolean))].map((u) => (
                        <option key={u} value={u!} />
                      ))}
                    </datalist>
                    <SubmitButton pendingLabel="Working…" className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700">
                      Add to the list
                    </SubmitButton>
                  </form>
                  <form
                    action={mergeLearningTargetAction.bind(null, t.id)}
                    className="mt-2 flex flex-wrap items-center gap-2"
                  >
                    <select
                      name="into"
                      required
                      defaultValue=""
                      aria-label="Existing target"
                      className="min-w-0 max-w-full flex-1 rounded-md border border-slate-300 px-2 py-1.5 text-sm"
                    >
                      <option value="" disabled>
                        Or it is the same as…
                      </option>
                      {[...new Set(sameGrade.map((l) => l.unit ?? "No unit"))].map((unit) => (
                        <optgroup key={unit} label={unit}>
                          {sameGrade
                            .filter((l) => (l.unit ?? "No unit") === unit)
                            .map((l) => (
                              <option key={l.id} value={l.id}>
                                {l.code} {l.name}
                              </option>
                            ))}
                        </optgroup>
                      ))}
                    </select>
                    <SubmitButton pendingLabel="Working…" className="rounded-md border border-slate-300 px-3 py-1.5 text-sm hover:bg-slate-50">
                      Merge into it
                    </SubmitButton>
                  </form>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {[...unitsByCourse.entries()].map(([course, units]) => (
        <section key={course} className="look-panel">
          <h2 className="text-2xl font-semibold">{courseLabel(course)}</h2>
          <div className="mt-4 space-y-3">
            {[...units.entries()].map(([unit, rows]) => (
              <details key={unit} className="group rounded-lg border border-slate-200 bg-white">
                <summary className="flex cursor-pointer list-none flex-wrap items-baseline justify-between gap-2 p-4 [&::-webkit-details-marker]:hidden">
                  <span className="text-sm font-semibold text-slate-900">
                    <span className="mr-1 inline-block w-3 text-slate-400 transition-transform group-open:rotate-90">›</span>
                    {unit}
                  </span>
                  <span className="text-xs text-slate-600">
                    {plural(rows.length, "target")} · {plural(rows.reduce((n, r) => n + r.questions, 0), "question")}
                  </span>
                </summary>
                <ul className="divide-y divide-slate-100 border-t border-slate-100">
                  {rows.map((t) => (
                    <li key={t.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)_auto] gap-3 px-4 py-3">
                      <span className="pt-0.5 font-mono text-xs text-slate-500">{t.code}</span>
                      <div>
                        <p className="text-sm text-slate-900">{t.name}</p>
                        {t.code && CHECKLIST_BY_CODE.has(t.code) && (() => {
                          const c = CHECKLIST_BY_CODE.get(t.code)!;
                          return (
                            <p className="mt-0.5 text-xs text-slate-600">
                              Checklist {c.key}
                              {c.gdc && " · GDC"}
                              {c.exam && <> · <span className="italic">{c.exam}</span></>}
                              {c.pastPapers.length > 0 && ` · Past papers: ${c.pastPapers.join(", ")}`}
                            </p>
                          );
                        })()}
                        {t.code && AI_SL_FEEDS[t.code] && (
                          <p className="mt-0.5 text-xs text-slate-600">
                            Wider target: its marks count towards checklist {AI_SL_FEEDS[t.code].join(", ")}
                          </p>
                        )}
                        <p className="mt-0.5 text-xs text-slate-500">
                          {t.questions === 0
                            ? "Not on a paper yet"
                            : `${plural(t.questions, "question")} · ${t.assessments.join(", ")}`}
                        </p>
                        {(aliases.get(t.id)?.length ?? 0) > 0 && (
                          <details className="mt-1">
                            <summary className="cursor-pointer text-xs text-slate-500">
                              Also matches {plural(aliases.get(t.id)!.length, "older wording")}
                            </summary>
                            <ul className="mt-1 space-y-0.5">
                              {aliases.get(t.id)!.map((a) => (
                                <li key={a} className="text-xs italic text-slate-600">
                                  {a}
                                </li>
                              ))}
                            </ul>
                          </details>
                        )}
                      </div>
                      {builtIn && t.code && isLibraryCode(t.code) ? (
                        <span />
                      ) : (
                        <form action={removeLearningTargetAction.bind(null, t.id)}>
                          <SubmitButton
                            pendingLabel="Removing…"
                            className="rounded-md border border-slate-300 px-2 py-1 text-xs text-slate-600 hover:bg-slate-50"
                          >
                            {t.questions === 0 ? "Delete" : "Take off the list"}
                          </SubmitButton>
                          {t.questions > 0 && (
                            <p className="mt-1 max-w-[14rem] text-[11px] leading-snug text-slate-500">
                              Its questions keep it: it goes back to Waiting for approval, to merge or add again.
                            </p>
                          )}
                        </form>
                      )}
                    </li>
                  ))}
                </ul>
              </details>
            ))}
          </div>
        </section>
      ))}

      {library.length === 0 && (
        <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
          Your list is empty for now. It builds up from your own papers: when a paper is set up, its learning
          targets wait above until you add them under a course and unit of your choice.
        </p>
      )}

      <p className="text-xs text-slate-500">
        {builtIn
          ? "The wording of the list itself is kept in the app\u2019s code (lib/learning-targets/library.ts), so a reworded target keeps its code and its history. Ask for a change there. "
          : "Each target gets a short code when it joins the list (course, unit, number) and keeps it, so its history stays together. "}
        <Link href="/targets" className="underline underline-offset-2">
          Back to Targets
        </Link>
      </p>
    </div>
  );
}
