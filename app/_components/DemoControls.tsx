"use client";

import { useTransition } from "react";
import { loadDemoAction, removeDemoAction } from "../demo-actions";

/** On an empty copy: one button to load a class of invented students to explore with. */
export function LoadDemoButton() {
  const [pending, start] = useTransition();
  return (
    <p className="mt-5 border-t border-slate-100 pt-4 text-sm text-slate-600">
      Want to look around first?{" "}
      <button
        type="button"
        disabled={pending}
        onClick={() => start(() => loadDemoAction())}
        className="font-medium text-slate-900 underline underline-offset-2 disabled:opacity-60"
      >
        {pending ? "Loading the demo class…" : "Load a demo class"}
      </button>{" "}
      with invented students and one marked test. You can remove it in one click.
    </p>
  );
}

/** While the demo class is loaded: says so, and removes it. */
export function DemoNotice() {
  const [pending, start] = useTransition();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-6 py-4">
      <p className="text-sm text-slate-700">
        The demo class is loaded. Its students are invented and nothing in it is sent to the AI.
      </p>
      <button
        type="button"
        disabled={pending}
        onClick={() => start(() => removeDemoAction())}
        className="rounded-md border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 hover:bg-slate-100 disabled:opacity-60"
      >
        {pending ? "Removing…" : "Remove the demo class"}
      </button>
    </div>
  );
}
