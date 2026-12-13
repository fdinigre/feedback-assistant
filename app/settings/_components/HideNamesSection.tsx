"use client";

import { useTransition } from "react";
import { setHideNamesAction } from "../actions";

/**
 * For showing the app to a colleague: every student name on screen becomes that
 * student's code. A switch, not a setting to forget about — the sidebar says so
 * for as long as it is on.
 */
export function HideNamesSection({ hidden }: { hidden: boolean }) {
  const [pending, start] = useTransition();
  return (
    <section id="names" className="look-panel scroll-mt-4 rounded-lg border border-slate-200 bg-white p-6">
      <h2 className="text-lg font-semibold">Hide student names on screen</h2>
      <p className="mt-1 text-sm text-slate-700">
        For when you show your screen to someone else. Every student name the app shows becomes that
        student&rsquo;s code, and a scanned page that has a name mask is shown with the mask on.
      </p>
      <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-700">
        <li>Downloads and printed copies still carry real names.</li>
        <li>
          Text you copy for Toddle while this is on carries the code, so switch names back on before copying.
        </li>
        <li>
          Matching uploaded IA files to students by file name does not work while this is on; pick the
          student by hand, or switch names back on.
        </li>
        <li>
          The app cannot hide a name it did not put there: one typed in your own notes, written by a
          student outside the masked area, in an uploaded file&rsquo;s name, or in a marks sheet or
          conference schedule you uploaded.
        </li>
      </ul>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          role="switch"
          aria-checked={hidden}
          disabled={pending}
          onClick={() => start(() => setHideNamesAction(!hidden))}
          className={
            hidden
              ? "rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
              : "rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-60"
          }
        >
          {hidden ? "Show names again" : "Hide names"}
        </button>
        <span className="text-sm text-slate-700">
          {hidden ? "Names are hidden: codes are shown instead." : "Names are showing."}
        </span>
      </div>
    </section>
  );
}
