"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/app/_components/SubmitButton";
import { addToProfilesAction, type ProfileState } from "../actions";

/**
 * End of semester: the grades decided here become each student's "previous
 * grade" on their profile. Press it again after a change to update them.
 */
export function AddToProfiles({
  classId,
  semester,
  inProfiles,
  total,
}: {
  classId: number;
  semester: string;
  inProfiles: number;
  total: number;
}) {
  const [state, action] = useActionState<ProfileState>(addToProfilesAction.bind(null, classId, semester), {
    done: 0,
    error: null,
    message: null,
  });
  return (
    <form action={action} className="space-y-2 border-t border-slate-200 px-2 pt-3">
      <p className="text-xs text-slate-600">
        When the semester ends, add the grades you decided here to each student&rsquo;s profile as their previous
        grade. {inProfiles > 0 && `${inProfiles} of ${total} are in already; pressing again updates them.`}
      </p>
      <SubmitButton
        pendingLabel="Adding…"
        className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50"
      >
        Add {semester} grades to profiles
      </SubmitButton>
      {state.error && <p className="text-xs text-red-700">{state.error}</p>}
      {state.message && !state.error && (
        <p role="status" className="text-xs font-medium text-emerald-700">
          {state.message}
        </p>
      )}
    </form>
  );
}
