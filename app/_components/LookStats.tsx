/**
 * A row of summary numbers for the top of a page, in the new look only. The
 * `look-only` class keeps it out of the usual look and out of print (see
 * globals.css), so a page can include it without asking which look is on.
 */
export type LookStat = {
  label: string;
  value: string;
  note: string;
  tone: "navy" | "blue" | "amber" | "teal" | "red";
};

// Written out in full so Tailwind finds each class.
const EDGE: Record<LookStat["tone"], string> = {
  navy: "border-l-blue-700",
  blue: "border-l-blue-400",
  amber: "border-l-amber-400",
  teal: "border-l-emerald-500",
  red: "border-l-rose-500",
};

export function LookStats({ stats, className = "" }: { stats: LookStat[]; className?: string }) {
  return (
    <div className={`look-only grid gap-5 [grid-template-columns:repeat(auto-fit,minmax(13rem,1fr))] ${className}`}>
      {stats.map((s) => (
        <div
          key={s.label}
          className={`look-keep rounded-lg border border-l-[6px] border-slate-200 bg-white px-6 py-5 ${EDGE[s.tone]}`}
        >
          <p className="text-[13px] font-extrabold uppercase tracking-wider text-slate-600">{s.label}</p>
          <p className="mt-1 text-4xl font-extrabold text-blue-700">{s.value}</p>
          <p className="mt-0.5 text-[15px] text-slate-600">{s.note}</p>
        </div>
      ))}
    </div>
  );
}
