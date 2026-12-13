"use client";

import { LOOK_COOKIE } from "@/lib/look";

/**
 * A trial, so it is a switch you can flip back: the navy-and-teal look with the
 * header and tabs in place of the sidebar. Kept in a cookie in this browser only,
 * so a copy shared with another teacher stays on the look it had.
 */
export function NewLookSection({ on }: { on: boolean }) {
  function flip() {
    document.cookie = `${LOOK_COOKIE}=${on ? "classic" : "new"}; path=/; max-age=31536000; samesite=lax`;
    // The header, the tabs and every colour change together, so load the page again.
    window.location.reload();
  }

  return (
    <section id="look" className="look-panel scroll-mt-4 rounded-lg border border-slate-200 bg-white p-6">
      <h2 className="text-lg font-semibold">Try the new look</h2>
      <p className="mt-1 text-sm text-slate-700">
        A trial of the navy and teal design: a header with tabs instead of the sidebar, summary cards
        on the home page, and tables with a dark heading row. Nothing about your data or the marking
        changes, printed pages stay as they are, and you can switch back here at any time.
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
