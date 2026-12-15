"use client";

import { useActionState } from "react";
import {
  detectVersionsAction,
  setSubmissionVersionAction,
  type DetectVersionsState,
} from "@/lib/assessment/version-actions";

/** Which version of the test one paper is; saved as soon as it is changed. */
export function PaperVersionSelect({
  submissionId,
  labels,
  current,
}: {
  submissionId: number;
  labels: string[];
  current: string | null;
}) {
  return (
    <form action={setSubmissionVersionAction.bind(null, submissionId)} className="mt-1 flex items-center gap-2 text-sm">
      <label className={current ? "text-slate-700" : "font-medium text-amber-800"}>
        Version{" "}
        <select
          key={current ?? "none"}
          name="version"
          defaultValue={current ?? ""}
          onChange={(e) => e.currentTarget.form?.requestSubmit()}
          className={`ml-1 rounded-md border px-2 py-0.5 text-sm ${current ? "border-slate-300" : "border-amber-400 bg-amber-50"}`}
        >
          <option value="">Not set</option>
          {labels.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
      </label>
      {!current && <span className="text-xs text-amber-800">read from the paper when it is marked, or choose it here</span>}
    </form>
  );
}

/** Reads the version printed on every paper that has none set yet. */
export function DetectVersions({ assessmentId, unset }: { assessmentId: number; unset: number }) {
  const [state, formAction, pending] = useActionState<DetectVersionsState, FormData>(detectVersionsAction, {
    error: null,
  });
  return (
    <form action={formAction} className="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-dashed border-slate-300 p-3">
      <input type="hidden" name="assessmentId" value={assessmentId} />
      <p className="min-w-0 flex-1 text-sm text-slate-700">
        This test has versions. {unset > 0 ? `${unset} paper${unset === 1 ? " has" : "s have"} no version yet.` : "Every paper has its version."}{" "}
        The app can read the version printed on each paper&rsquo;s first page; check them before marking.
      </p>
      <button
        type="submit"
        disabled={pending || unset === 0}
        className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100 disabled:cursor-not-allowed disabled:text-slate-400"
      >
        {pending ? "Reading…" : "Read versions from the papers"}
      </button>
      {state.error && <p className="basis-full text-sm text-red-600">{state.error}</p>}
      {state.read !== undefined && (
        <p className="basis-full text-sm text-emerald-700">
          Read {state.read} version{state.read === 1 ? "" : "s"}.
          {state.unread ? ` ${state.unread} could not be read: choose those by hand.` : ""}
        </p>
      )}
    </form>
  );
}
