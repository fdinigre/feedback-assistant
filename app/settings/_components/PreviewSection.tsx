"use client";

import { useActionState } from "react";
import { SubmitButton } from "@/app/_components/SubmitButton";
import { clearPreviewAction, setPreviewAction, type PreviewState } from "../actions";

/**
 * Shows the app as a teacher opening it for the first time: no classes, no
 * papers, no learning targets, the setup steps from the start. Your own data is
 * not deleted or changed; the app just opens an empty second database until
 * you switch back.
 */
export function PreviewSection({ on }: { on: boolean }) {
  const [switchState, switchAction] = useActionState<PreviewState>(setPreviewAction.bind(null, !on), {
    error: null,
  });
  const [clearState, clearAction] = useActionState<PreviewState>(clearPreviewAction, { error: null });

  return (
    <section id="preview" className="look-panel scroll-mt-4 rounded-lg border border-slate-200 bg-white p-6">
      <h2 className="text-lg font-semibold">Preview as a new teacher</h2>
      <p className="mt-1 text-sm text-slate-700">
        See the app the way a colleague does the first time they open their copy: no classes, papers,
        students or learning targets, and your own settings back to their defaults. Your data is not deleted
        or changed. The app opens an empty second database until you switch back.
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
        <li>Anything you try in the preview (a class, an upload, a guide) stays in the preview.</li>
        <li>AI requests made in the preview are real requests, and they appear in the AI request log.</li>
        <li>The sidebar says &ldquo;Preview&rdquo; for as long as it is on.</li>
      </ul>
      <form action={switchAction} className="mt-4 flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel={on ? "Going back…" : "Opening the preview…"}
          className={
            on
              ? "rounded-md bg-amber-600 px-3 py-2 text-sm font-medium text-white hover:bg-amber-700"
              : "rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100"
          }
        >
          {on ? "Back to my data" : "Start the preview"}
        </SubmitButton>
        <span className="text-sm text-slate-700">
          {on ? "On: you are looking at the empty preview." : "Off: you are looking at your own data."}
        </span>
      </form>
      {switchState.error && <p className="mt-2 text-sm text-red-700">{switchState.error}</p>}
      {!on && (
        <form action={clearAction} className="mt-4 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-4">
          <SubmitButton
            pendingLabel="Emptying…"
            className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Empty the preview
          </SubmitButton>
          <span className="text-xs text-slate-600">
            The preview keeps what you tried in it. This throws that away, so the next preview starts empty.
          </span>
          {clearState.error && <p className="w-full text-sm text-red-700">{clearState.error}</p>}
          {clearState.done && <p className="w-full text-sm text-emerald-700">{clearState.done}</p>}
        </form>
      )}
    </section>
  );
}
