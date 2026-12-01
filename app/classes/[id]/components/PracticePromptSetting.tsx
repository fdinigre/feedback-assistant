"use client";

import { useActionState } from "react";

import { SavedNote } from "@/app/_components/SavedNote";
import { SubmitButton } from "@/app/_components/SubmitButton";
import { setPracticePromptAction, type PracticePromptState } from "../actions";

/**
 * Whether this class's reports carry an "Ask AI for practice" prompt: something
 * the student pastes into an AI study helper to practise their own next steps.
 */
export function PracticePromptSetting({ classId, on }: { classId: number; on: boolean }) {
  const [state, action, pending] = useActionState<PracticePromptState, FormData>(
    setPracticePromptAction.bind(null, classId),
    { error: null, saves: 0 }
  );
  return (
    <form action={action} className="space-y-3">
      <label className="flex items-start gap-2 text-sm text-slate-800">
        <input type="checkbox" name="practice_prompt" value="on" defaultChecked={on} className="mt-1" />
        <span>
          Write an <span className="font-medium">Ask AI for practice</span> prompt in each report
          <span className="mt-0.5 block text-xs text-slate-500">
            In the student&rsquo;s own voice, for them to paste into an AI study helper so it gives them practice
            on their own next steps. It sits in its own box with its own Copy button, separate from the Toddle
            comment. Changing this affects reports written from now on; reports already written keep theirs.
          </span>
        </span>
      </label>
      <div className="flex items-center gap-3">
        <SubmitButton
          pendingLabel="Saving…"
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-50"
        >
          Save
        </SubmitButton>
        <SavedNote pending={pending} error={state.error} />
        {state.error && <span className="text-sm text-red-700">{state.error}</span>}
      </div>
    </form>
  );
}
