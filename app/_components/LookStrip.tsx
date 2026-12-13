/**
 * The cream strip under the tabs in the new look: the one thing to know before
 * reading the page. New look only (see `look-only` in globals.css).
 */
export function LookStrip({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <div
      className={`look-only flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 rounded-lg border border-amber-200 bg-amber-50 px-6 py-3 text-[15px] text-amber-900 ${className}`}
    >
      {children}
    </div>
  );
}
