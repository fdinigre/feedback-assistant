"use client";

import { useActionState } from "react";

import { SavedNote } from "@/app/_components/SavedNote";
import { SubmitButton } from "@/app/_components/SubmitButton";
import { saveDpRulesAction, type DpRulesState } from "../actions";

/**
 * The general marking rules this Diploma class's papers are marked under. Each
 * paper's own Instructions to Examiners, read from its markscheme, are added on
 * top and take precedence, and so do her marking notes.
 */
export function DpRulesEditor({
  classId,
  rules,
  edited,
  subjectLabel,
}: {
  classId: number;
  rules: string;
  edited: boolean;
  subjectLabel: string;
}) {
  const [state, action, pending] = useActionState<DpRulesState, FormData>(saveDpRulesAction.bind(null, classId), {
    error: null,
    saves: 0,
    reset: false,
  });
  return (
    <form action={action} className="space-y-3">
      <p className="max-w-[68ch] text-sm text-slate-700">
        The general rules the app marks this class&rsquo;s papers by, mark by mark.{" "}
        {edited
          ? "These are your own rules."
          : `This is the starting text for ${subjectLabel}: check it, and change anything your markschemes do differently.`}{" "}
        Each paper&rsquo;s own instructions to examiners, read from its markscheme, are added on top and win where
        they differ, and so do your marking notes.
      </p>
      <textarea
        // A new key after a reset shows the starting text again.
        key={`${state.saves}-${edited}`}
        name="rules"
        defaultValue={rules}
        rows={16}
        className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-xs leading-relaxed"
      />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel="Saving…"
          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
        >
          Save rules
        </SubmitButton>
        {edited && (
          <button
            type="submit"
            name="intent"
            value="reset"
            disabled={pending}
            className="text-sm text-slate-600 underline underline-offset-2 hover:text-slate-900 disabled:opacity-50"
          >
            Go back to the starting text
          </button>
        )}
        <SavedNote pending={pending} error={state.error} />
        {state.error && <span className="text-sm text-red-700">{state.error}</span>}
      </div>
    </form>
  );
}
