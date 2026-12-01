import type { SetupPart } from "@/lib/assessment/setup-checklist";

/**
 * Setup as a numbered list: each part ticked when done, the next one to do
 * highlighted, and what is still needed under it. Each title links to its section.
 */
export function SetupChecklistList({ checklist, ready }: { checklist: SetupPart[]; ready: boolean }) {
  const current = checklist.findIndex((part) => !part.done);
  return (
    <div id="setup-parts" className="mt-4 scroll-mt-4 rounded-lg border border-slate-200 bg-white p-5">
      <p className={`text-sm font-medium ${ready ? "text-emerald-700" : "text-slate-900"}`}>
        {ready
          ? "Setup is complete. The papers can be uploaded and marked."
          : "Setup has these parts. Do them in order; each links to its place on this page."}
      </p>
      <ol className="mt-3 space-y-2">
        {checklist.map((part, i) => (
          <li key={part.key} className="flex items-start gap-3">
            <span
              aria-hidden
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                part.done
                  ? "bg-emerald-100 text-emerald-800"
                  : i === current
                    ? "bg-blue-600 text-white"
                    : "bg-slate-100 text-slate-600"
              }`}
            >
              {part.done ? "✓" : i + 1}
            </span>
            <div className="min-w-0 text-sm">
              <a href={`#${part.anchor}`} className="font-medium text-slate-900 underline-offset-2 hover:underline">
                {part.title}
              </a>
              {part.missing.map((m) => (
                <p key={m} className="text-amber-800">
                  Still needed: {m}
                </p>
              ))}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}
