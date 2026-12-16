"use client";

import { useActionState, useState } from "react";
import { renameAssessmentAction, type RenameState } from "@/lib/assessment/actions";

const initialState: RenameState = { error: null };

/** The assessment's title with a Rename button beside it that turns it into a field. */
export function RenameAssessment({ assessmentId, title }: { assessmentId: number; title: string }) {
  const [editing, setEditing] = useState(false);
  const [state, formAction, pending] = useActionState(
    async (prev: RenameState, formData: FormData) => {
      const result = await renameAssessmentAction(assessmentId, prev, formData);
      if (result.saved) setEditing(false);
      return result;
    },
    initialState
  );

  if (!editing) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50"
        >
          Rename
        </button>
      </div>
    );
  }

  return (
    <form action={formAction} className="flex flex-wrap items-center gap-2">
      <label className="sr-only" htmlFor="assessment-title">
        Assessment title
      </label>
      <input
        id="assessment-title"
        name="title"
        defaultValue={title}
        autoFocus
        onFocus={(e) => e.currentTarget.select()}
        required
        maxLength={200}
        onKeyDown={(e) => {
          if (e.key === "Escape") setEditing(false);
        }}
        className="min-w-[18rem] rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-lg font-semibold text-slate-900"
      />
      <button
        type="submit"
        disabled={pending}
        className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50"
      >
        {pending ? "Saving…" : "Save"}
      </button>
      <button
        type="button"
        onClick={() => setEditing(false)}
        className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50"
      >
        Cancel
      </button>
      {state.error && <span className="text-xs text-red-700">{state.error}</span>}
    </form>
  );
}
