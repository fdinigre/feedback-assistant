"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/app/_components/SubmitButton";
import { importCommentsAction, type ImportState } from "../actions";

/**
 * Comments she wrote elsewhere (a document, a spreadsheet), pasted in and matched
 * to students by name on this computer. Nothing here goes to the AI.
 */
export function ImportComments({ classId, semester }: { classId: number; semester: string }) {
  const [state, action] = useActionState<ImportState, FormData>(importCommentsAction.bind(null, classId, semester), {
    done: 0,
    error: null,
    imported: [],
    unmatched: [],
    repeated: [],
  });
  return (
    <details className="look-panel" open={state.done > 0 || undefined}>
      <summary className="cursor-pointer font-medium">Bring in comments you wrote elsewhere</summary>
      <form action={action} className="mt-3 space-y-3">
        <p className="text-sm text-slate-600">
          Paste them from your document or spreadsheet: one comment per paragraph (or per line), each with the
          student&rsquo;s name in it or in front of it. The app matches them to students here, on this computer, and
          saves each as that student&rsquo;s comment for {semester}, replacing what is there. Nothing is sent to the AI.
        </p>
        <textarea
          name="pasted"
          rows={10}
          className="w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
          placeholder={"Name: comment…\n\nName: comment…"}
        />
        <label className="flex items-center gap-2 text-sm text-slate-700">
          <input type="checkbox" name="models" defaultChecked />
          Also use them as models, so new drafts read like these
        </label>
        <SubmitButton
          pendingLabel="Matching and saving…"
          className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
        >
          Match and save comments
        </SubmitButton>
        {state.error && <p className="text-sm text-red-700">{state.error}</p>}
        {state.imported.length > 0 && (
          <p role="status" className="text-sm font-medium text-emerald-700">
            Saved {state.imported.length} comment{state.imported.length === 1 ? "" : "s"} ✓ ({state.imported.join(", ")})
          </p>
        )}
        {state.repeated.length > 0 && (
          <p className="text-sm text-amber-800">More than one comment for {state.repeated.join(", ")}: the last one was kept.</p>
        )}
        {state.unmatched.length > 0 && (
          <div className="text-sm text-amber-800">
            <p>Not matched to a student (add the name in front and paste these again):</p>
            <ul className="mt-1 list-disc pl-5">
              {state.unmatched.map((u, i) => (
                <li key={i}>{u}</li>
              ))}
            </ul>
          </div>
        )}
      </form>
    </details>
  );
}
