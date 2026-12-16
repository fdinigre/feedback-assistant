"use client";

import { LOOK_COOKIE } from "@/lib/look";

/**
 * The navy-and-teal look, with the header and tabs in place of the sidebar, is
 * the standard look; this switch goes back to the usual one and returns. Kept in
 * a cookie in this browser only.
 */
export function NewLookSection({ on }: { on: boolean }) {
  function flip() {
    document.cookie = `${LOOK_COOKIE}=${on ? "classic" : "new"}; path=/; max-age=31536000; samesite=lax`;
    // The header, the tabs and every colour change together, so load the page again.
    window.location.reload();
  }

  return (
    <section id="look" className="look-panel scroll-mt-4 rounded-lg border border-slate-200 bg-white p-6">
      <h2 className="text-lg font-semibold">The new look</h2>
      <p className="mt-1 text-sm text-slate-700">
        The navy and teal design, the standard look: a header with tabs instead of the sidebar, summary
        cards on the home page, and tables with a dark heading row. You can go back to the usual look
        here at any time; nothing about your data or the marking changes, and printed pages stay as they are.
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <button
          type="button"
          role="switch"
          aria-checked={on}
          onClick={flip}
          className={
            on
              ? "rounded-md bg-blue-600 px-3 py-2 text-sm font-medium text-white hover:bg-blue-700"
              : "rounded-md border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100"
          }
        >
          {on ? "Go back to the usual look" : "Turn on the new look"}
        </button>
        <span className="text-sm text-slate-700">
          {on ? "The new look is on in this browser." : "The usual look is on."}
        </span>
      </div>
    </section>
  );
}
