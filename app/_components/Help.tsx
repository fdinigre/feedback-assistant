import { GLOSSARY, type GlossaryTerm } from "@/lib/glossary";

/**
 * A "?" beside a word the app uses, opening one or two plain sentences on what it
 * means. A <details>, so it works with the keyboard and needs no script; the
 * explanation is there for a new teacher and out of the way for everyone else.
 */
export function Help({ term, label }: { term: GlossaryTerm; label: string }) {
  return (
    <details className="relative ml-2 inline-block align-middle font-sans text-sm font-normal normal-case tracking-normal">
      <summary
        aria-label={`What is ${label}?`}
        className="flex h-6 w-6 cursor-pointer list-none items-center justify-center rounded-full border border-slate-300 bg-white text-xs font-semibold text-slate-600 hover:bg-slate-100 [&::-webkit-details-marker]:hidden"
      >
        ?
      </summary>
      <p className="absolute left-0 top-8 z-10 w-72 rounded-lg border border-slate-200 bg-white p-3 text-sm leading-snug text-slate-700 shadow-sm">
        {GLOSSARY[term]}
      </p>
    </details>
  );
}
