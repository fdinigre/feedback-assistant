"use client";

import { useActionState } from "react";

import { SavedNote } from "@/app/_components/SavedNote";
import { SubmitButton } from "@/app/_components/SubmitButton";
import { setSolutionRoleAction } from "@/lib/assessment/actions";

/**
 * What the grader does with the teacher's solution: mark against it as the key,
 * or read it as one good answer, so a different answer that is as good earns the same.
 */
export function SolutionRole({ assessmentId, exemplar }: { assessmentId: number; exemplar: boolean }) {
  const [saves, action, pending] = useActionState(async (n: number, formData: FormData) => {
    await setSolutionRoleAction(assessmentId, formData);
    return n + 1;
  }, 0);
  return (
    <form action={action} className="mt-3 rounded-md border border-slate-200 bg-slate-50 p-3">
      <p className="text-sm font-medium text-slate-800">How should the app use your solution?</p>
      <label className="mt-2 flex items-start gap-2 text-sm text-slate-700">
        <input type="radio" name="role" value="key" defaultChecked={!exemplar} className="mt-1" />
        <span>
          <span className="font-medium">As the answer key.</span> Answers are marked against it: right or wrong, with
          partial credit as it allows. For questions with one correct answer.
        </span>
      </label>
      <label className="mt-2 flex items-start gap-2 text-sm text-slate-700">
        <input type="radio" name="role" value="exemplar" defaultChecked={exemplar} className="mt-1" />
        <span>
          <span className="font-medium">As an exemplar.</span> One good answer, not the only one: an answer that is as
          correct and complete earns the same, however it is worded. For open questions, explanations and extended
          responses.
        </span>
      </label>
      <div className="mt-2 flex items-center gap-3">
        <SubmitButton
          pendingLabel="Saving…"
          className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-100"
        >
          Save
        </SubmitButton>
        <SavedNote pending={pending} error={null} />
        <span className="sr-only">{saves}</span>
      </div>
    </form>
  );
}
