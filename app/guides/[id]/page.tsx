import Link from "next/link";
import { notFound } from "next/navigation";
import { Breadcrumb } from "@/app/_components/Breadcrumb";
import { SubmitButton } from "@/app/_components/SubmitButton";
import { getSubject } from "@/lib/profiles/subjects";
import { bandParts, normaliseGuide } from "@/lib/guides/extract";
import { getSubjectGuideById } from "@/lib/guides/store";
import { listClasses } from "@/lib/db/queries";
import { confirmGuideAction, discardGuideAction } from "../actions";

export const dynamic = "force-dynamic";

/**
 * What was read from a subject guide, laid out criterion by criterion for the
 * teacher to check against the guide and correct. Nothing here is used by the
 * app until it has been confirmed.
 */
export default async function GuidePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ saved?: string }>;
}) {
  const { id } = await params;
  const justSaved = Boolean((await searchParams).saved);
  const guide = getSubjectGuideById(Number(id));
  if (!guide) notFound();
  const subject = getSubject(guide.subject);
  const { problems } = normaliseGuide(guide.content);
  const confirmed = guide.status === "confirmed";
  // The classes that use this guide, to go back to once it is checked.
  const classes = listClasses().filter((c) => c.subject === guide.subject);
  // Stored in UTC; shown in this computer's own time.
  const confirmedAt = guide.confirmed_at
    ? new Date(`${guide.confirmed_at.replace(" ", "T")}Z`).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <div className="max-w-3xl pb-16">
      <Breadcrumb items={[{ label: "Classes", href: "/classes" }, { label: "Subject guide" }]} />
      <h1 className="text-2xl font-semibold tracking-tight">
        {subject?.label ?? guide.subject}: criteria read from the guide
      </h1>
      <p className="mt-2 text-sm text-slate-700">
        Read from <span className="font-medium">{guide.file_name}</span>
        {guide.year === "MYP5" ? ", for MYP year 5" : ""}. Check each descriptor against the guide and
        correct anything that was misread. Each strand or point of a band is its own box, and its own
        checklist item when marking. To take one out of a level band, empty its box and
        save. The wording stays on this computer.
      </p>

      <p
        className={`mt-4 rounded-lg border px-4 py-3 text-sm ${
          confirmed
            ? "border-emerald-200 bg-emerald-50 text-emerald-900"
            : "border-amber-200 bg-amber-50 text-amber-900"
        }`}
      >
        {confirmed
          ? `Confirmed${confirmedAt ? ` at ${confirmedAt}` : ""}. These criteria are saved for every class with this subject. You can still correct them and confirm again.`
          : "Not confirmed yet. Nothing below is used until you confirm it."}
      </p>

      {justSaved && confirmed && (
        <p role="status" className="mt-3 rounded-lg border border-emerald-300 bg-emerald-100 px-4 py-3 text-sm font-medium text-emerald-900">
          ✓ Saved. Your changes are stored and the criteria are confirmed{confirmedAt ? ` (${confirmedAt})` : ""}.
          {classes.length > 0 && (
            <>
              {" "}
              Back to{" "}
              {classes.map((c, i) => (
                <span key={c.id}>
                  {i > 0 ? ", " : ""}
                  <Link href={`/classes/${c.id}`} className="underline underline-offset-2">
                    {c.name}
                  </Link>
                </span>
              ))}{" "}
              to add students and set up an assessment.
            </>
          )}
        </p>
      )}

      {problems.length > 0 && (
        <ul className="mt-3 list-disc space-y-1 rounded-lg border border-amber-200 bg-white px-8 py-3 text-sm text-amber-900">
          {problems.map((p) => (
            <li key={p}>{p}</li>
          ))}
        </ul>
      )}

      <form action={confirmGuideAction.bind(null, guide.id)} className="mt-6 space-y-8">
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            Guide title
            <input
              name="title"
              defaultValue={guide.content.title}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Edition
            <input
              name="edition"
              defaultValue={guide.content.edition}
              className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-normal"
            />
          </label>
        </div>

        {guide.content.criteria.map((c, i) => (
          <section key={c.key} className="rounded-lg border border-slate-200 bg-white p-5">
            <div className="flex flex-wrap items-baseline gap-3">
              <h2 className="text-lg font-semibold">Criterion {c.key}</h2>
              <input
                name={`c${i}_name`}
                defaultValue={c.name}
                aria-label={`Title of criterion ${c.key}`}
                className="min-w-0 flex-1 rounded-md border border-slate-300 px-3 py-1.5 text-sm"
              />
              <span className="text-sm text-slate-600">out of {c.max}</span>
            </div>
            {c.strands.length > 0 && (
              <ul className="mt-3 space-y-1 text-sm text-slate-700">
                {c.strands.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ul>
            )}
            <div className="mt-4 space-y-3">
              {c.bands.map((b, j) => {
                const { stem, parts } = bandParts(b);
                return (
                  <fieldset key={b.levels} className="rounded-md border border-slate-200 p-3">
                    <legend className="px-1 text-sm font-semibold text-slate-900">
                      {c.max > 8 || guide.year === "DP" ? "Marks" : "Levels"} {b.levels}
                    </legend>
                    {stem && <p className="mb-2 text-sm text-slate-600">{stem}</p>}
                    <div className="space-y-2">
                      {parts.map((part, k) => (
                        <label key={k} className="flex items-start gap-3 text-sm">
                          {(part.strand || parts.length > 1) && (
                            <span className="mt-2 w-6 shrink-0 text-right font-medium text-slate-700">
                              {part.strand || "•"}
                            </span>
                          )}
                          <textarea
                            name={`c${i}_b${j}_p${k}`}
                            defaultValue={part.text}
                            aria-label={
                              part.strand
                                ? `Criterion ${c.key}, levels ${b.levels}, strand ${part.strand}`
                                : parts.length > 1
                                  ? `Criterion ${c.key}, levels ${b.levels}, point ${k + 1}`
                                  : `Criterion ${c.key}, levels ${b.levels}`
                            }
                            rows={Math.min(6, Math.max(1, Math.ceil(part.text.length / 80)))}
                            className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                          />
                        </label>
                      ))}
                    </div>
                  </fieldset>
                );
              })}
              {c.bands.length === 0 && (
                <p className="text-sm text-amber-800">No descriptors were read for this criterion.</p>
              )}
            </div>
          </section>
        ))}

        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton
            pendingLabel="Saving…"
            className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
          >
            {confirmed ? "Save and confirm again" : "Confirm these criteria"}
          </SubmitButton>
          {justSaved && confirmed && <span className="text-sm font-medium text-emerald-800">✓ Saved</span>}
          <Link href="/classes" className="text-sm text-slate-700 underline underline-offset-2">
            Back to classes
          </Link>
        </div>
      </form>

      <form action={discardGuideAction.bind(null, guide.id)} className="mt-10 border-t border-slate-200 pt-4">
        <SubmitButton pendingLabel="Discarding…" className="text-sm text-rose-700 underline underline-offset-2">
          Discard this and upload the guide again
        </SubmitButton>
      </form>
    </div>
  );
}
