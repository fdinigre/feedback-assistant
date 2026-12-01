"use client";

import Link from "next/link";
import { useActionState } from "react";
import { uploadGuideAction, type GuideUploadState } from "@/app/guides/actions";
import { useGuideForClassAction } from "@/app/classes/actions";
import { SubmitButton } from "@/app/_components/SubmitButton";

const initial: GuideUploadState = { error: null };

/**
 * The class's subject guide: upload it once and the criteria and level
 * descriptors are read from it, for the teacher to check. A class with a subject
 * needs it before its first assessment; a guide already on file for another
 * subject can be used instead, which gives the class that subject.
 */
export function SubjectGuide({
  classId,
  subjectLabel,
  guide,
  others = [],
}: {
  classId: number;
  /** Null when the class has no subject set yet. */
  subjectLabel: string | null;
  guide: { id: number; fileName: string; confirmed: boolean; criteria: number } | null;
  /** Confirmed guides of other subjects, for the same programme. */
  others?: { id: number; label: string; fileName: string }[];
}) {
  const [state, formAction, pending] = useActionState(uploadGuideAction.bind(null, classId), initial);

  if (!subjectLabel) {
    return (
      <p className="text-sm text-slate-700">
        Set this class&rsquo;s subject first (on the Classes page, Edit). Then its guide can be uploaded here.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-slate-700">
        Upload the IB guide for {subjectLabel} and the app reads the criteria and level descriptors from it
        for you to check. It takes a few minutes, and is done once for every class with this subject.
      </p>
      {guide && (
        <p className="text-sm">
          <Link href={`/guides/${guide.id}`} className="font-medium text-blue-700 underline underline-offset-2">
            {guide.criteria} criteria read from {guide.fileName}
          </Link>{" "}
          <span className={guide.confirmed ? "text-emerald-800" : "text-amber-800"}>
            {guide.confirmed ? "— confirmed" : "— waiting for you to check and confirm"}
          </span>
        </p>
      )}
      <form action={formAction} className="flex flex-wrap items-center gap-3">
        <input
          type="file"
          name="guide"
          accept="application/pdf,.pdf"
          aria-label="Subject guide PDF"
          className="text-sm"
        />
        <button
          type="submit"
          disabled={pending}
          className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-60"
        >
          {pending ? "Reading the guide… this takes a few minutes" : guide ? "Read a new copy of the guide" : "Read the guide"}
        </button>
      </form>
      {state.error && <p className="text-sm text-red-700">{state.error}</p>}
      {!guide?.confirmed && others.length > 0 && (
        <form
          action={useGuideForClassAction.bind(null, classId)}
          className="flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3"
        >
          <span className="text-sm text-slate-700">Or use a guide you already uploaded:</span>
          <select name="guideId" aria-label="A guide already uploaded" className="rounded-md border border-slate-300 px-2 py-1.5 text-sm">
            {others.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label} ({o.fileName})
              </option>
            ))}
          </select>
          <SubmitButton
            pendingLabel="Using it…"
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
          >
            Use this guide
          </SubmitButton>
          <span className="w-full text-xs text-slate-600">The class then takes that guide&rsquo;s subject.</span>
        </form>
      )}
    </div>
  );
}
