"use client";

import { useState, useTransition } from "react";
import { STEP_KINDS, STEP_KIND_LABEL, STEP_STATUS_LABEL, type Step } from "@/lib/report/steps";
import { setStepTickAction } from "../actions";

const CHECK_TONE = { done: "text-emerald-700", partly: "text-amber-700", not_yet: "text-rose-700", no_evidence: "text-slate-500" } as const;

/**
 * A student's next steps as one running list across assessments, grouped by kind.
 * A tick is saved. A step a later paper showed moves to "Done" by itself; one given
 * again on a later report is marked, not listed twice.
 */
export function NextStepsChecklist({ studentId, open, done }: { studentId: number; open: Step[]; done: Step[] }) {
  // Ticks show at once and are then saved; a failed save puts the box back.
  const [local, setLocal] = useState<Record<string, boolean>>({});
  const [error, setError] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function tick(key: string, value: boolean) {
    setLocal((prev) => ({ ...prev, [key]: value }));
    setError(null);
    startTransition(async () => {
      const res = await setStepTickAction(studentId, key, value);
      if (res.error) {
        setLocal((prev) => ({ ...prev, [key]: !value }));
        setError(res.error);
      }
    });
  }

  if (open.length === 0 && done.length === 0) {
    return <p className="text-sm text-slate-500">No next steps on the approved reports yet.</p>;
  }

  return (
    <div className="space-y-4">
      {open.length === 0 && <p className="text-sm text-emerald-800">Nothing open: every step so far is done.</p>}
      {STEP_KINDS.map((kind) => {
        const steps = open.filter((s) => s.kind === kind);
        if (steps.length === 0) return null;
        return (
          <div key={kind}>
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-600">{STEP_KIND_LABEL[kind]}</p>
            <ul className="mt-2 space-y-3">
              {steps.map((step) => {
                const checked = local[step.key] ?? false;
                return (
                  <li key={step.key} className="flex items-start gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={(e) => tick(step.key, e.target.checked)}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300"
                      aria-label="Done"
                    />
                    <div className="min-w-0">
                      <p className={checked ? "text-slate-400 line-through" : "text-slate-800"}>{step.text}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        From {step.from}
                        {step.again.length > 0 && (
                          <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 font-medium text-amber-800">
                            Again on {step.again.join(", ")}
                          </span>
                        )}
                      </p>
                      {step.lastCheck && step.lastCheck.status !== "no_evidence" && (
                        <p className="mt-0.5 text-xs">
                          <span className={`font-medium ${CHECK_TONE[step.lastCheck.status]}`}>
                            {STEP_STATUS_LABEL[step.lastCheck.status]} on {step.lastCheck.title}
                          </span>
                          {step.lastCheck.note && <span className="text-slate-600"> — {step.lastCheck.note}</span>}
                        </p>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
      {error && <p className="text-xs text-rose-700">Not saved: {error}</p>}
      {done.length > 0 && (
        <details>
          <summary className="cursor-pointer text-xs font-semibold uppercase tracking-wider text-slate-600">
            Done ({done.length})
          </summary>
          <ul className="mt-2 space-y-2">
            {done.map((step) => (
              <li key={step.key} className="flex items-start gap-2 text-sm">
                {step.done?.by === "teacher" ? (
                  <input
                    type="checkbox"
                    checked={local[step.key] ?? true}
                    onChange={(e) => tick(step.key, e.target.checked)}
                    className="mt-0.5 h-4 w-4 shrink-0 rounded border-slate-300"
                    aria-label="Done"
                  />
                ) : (
                  <span className="mt-0.5 w-4 shrink-0 text-emerald-700" aria-hidden>
                    ✓
                  </span>
                )}
                <div className="min-w-0">
                  <p className="text-slate-500">{step.text}</p>
                  <p className="mt-0.5 text-xs text-slate-500">
                    {step.done?.by === "teacher"
                      ? `Ticked by you on ${step.done.at}`
                      : step.done
                        ? `Shown on ${step.done.title}${step.lastCheck?.note ? ` — ${step.lastCheck.note}` : ""}`
                        : ""}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}
