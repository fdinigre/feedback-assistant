import Link from "next/link";
import { computeCompleteness } from "@/lib/assessment/completeness";
import { buildSteps, stepHref, type StepState } from "@/lib/assessment/steps";
import { listSubmissions } from "@/lib/db/queries";

const TILE: Record<StepState, string> = {
  done: "border border-emerald-200 bg-emerald-50 hover:border-emerald-300",
  current: "border-2 border-blue-600 bg-white",
  todo: "border border-slate-200 bg-slate-50 hover:border-slate-300",
};
const DETAIL: Record<StepState, string> = {
  done: "text-emerald-800",
  current: "text-blue-800",
  todo: "text-slate-600",
};
const TITLE: Record<StepState, string> = {
  done: "text-emerald-900",
  current: "text-blue-900",
  todo: "text-slate-700",
};

/**
 * The same five steps across the top of every page of an assessment: what is
 * done, what to do now, what comes after. Until now the order lived in the
 * teacher's head — three pages and no sign of which came first.
 */
export function AssessmentSteps({ assessmentId }: { assessmentId: number }) {
  const steps = buildSteps({
    missing: computeCompleteness(assessmentId).missing,
    statuses: listSubmissions(assessmentId).map((s) => s.status),
  });
  return (
    <nav aria-label="Steps for this assessment" className="mt-5 print:hidden">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {steps.map((step) => (
          <li key={step.key}>
            <Link
              href={stepHref(assessmentId, step.key)}
              aria-current={step.state === "current" ? "step" : undefined}
              className={`flex h-full flex-col gap-0.5 rounded-lg px-3.5 py-3 ${TILE[step.state]}`}
            >
              <span className={`text-xs ${DETAIL[step.state]}`}>
                {step.number} · {step.detail}
              </span>
              <span className={`font-semibold ${TITLE[step.state]}`}>{step.title}</span>
            </Link>
          </li>
        ))}
      </ol>
    </nav>
  );
}
