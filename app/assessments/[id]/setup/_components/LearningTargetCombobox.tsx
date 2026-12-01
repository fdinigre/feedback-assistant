"use client";

import { useMemo, useState } from "react";
import type { LearningTargetRow } from "@/lib/types";

export function LearningTargetCombobox({
  name,
  targets,
  defaultValue,
}: {
  name: string;
  targets: LearningTargetRow[];
  defaultValue?: string;
}) {
  const [value, setValue] = useState(defaultValue ?? "");
  const [open, setOpen] = useState(false);

  const matches = useMemo(() => {
    if (!value.trim()) return targets.slice(0, 12);
    // Every word typed must appear in the code, wording or unit, in any order.
    const words = value.trim().toLowerCase().split(/\s+/);
    return targets
      .filter((t) => {
        const hay = `${t.code ?? ""} ${t.name} ${t.unit ?? ""}`.toLowerCase();
        return words.every((w) => hay.includes(w));
      })
      .slice(0, 12);
  }, [value, targets]);

  const isNew =
    value.trim() !== "" &&
    !targets.some((t) => t.name.toLowerCase() === value.trim().toLowerCase());

  return (
    <div className="relative">
      <input
        type="text"
        name={name}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Learning target"
        autoComplete="off"
        className="w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
      />
      {open && (matches.length > 0 || isNew) && (
        <ul className="absolute z-10 mt-1 max-h-72 w-full overflow-auto rounded-md border border-slate-200 bg-white text-sm shadow-md">
          {matches.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onMouseDown={() => setValue(t.name)}
                className="block w-full px-3 py-1.5 text-left hover:bg-slate-50"
              >
                {t.code && <span className="mr-2 font-mono text-xs text-slate-500">{t.code}</span>}
                {t.name}
                {t.status === "proposed" && (
                  <span className="ml-2 text-xs text-amber-700">waiting for approval</span>
                )}
              </button>
            </li>
          ))}
          {isNew && (
            <li className="border-t border-slate-100 px-3 py-1.5 text-xs text-slate-500">
              Not on your list: saving adds &ldquo;{value.trim()}&rdquo; as a new target waiting for
              approval on the Learning targets page.
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
