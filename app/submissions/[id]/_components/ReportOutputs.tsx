"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";
import type { ReportSections } from "@/lib/types";
import { firstNameOf, injectName, injectNameSections } from "@/lib/render/names";
import { PracticePromptBox } from "./PracticePromptBox";

/** What the approved report needs to show its copy-ready view. */
export type ReportOutputsInfo = {
  studentName: string;
  /** The student's class, whose page is where MAP and CAT4 are imported. */
  classId: number | null;
  pseudonym?: string;
  /** The marks table / levels / grade for the cover summary. */
  summary: ReactNode;
  /** A line under the Toddle comment, e.g. the DP grade to record. */
  recordLine?: ReactNode;
};

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable — the teacher can still select the text manually.
    }
  }
  return (
    <button
      type="button"
      onClick={copy}
      className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100"
    >
      {copied ? "Copied!" : "Copy"}
    </button>
  );
}

function Bullets({ label, items }: { label: string; items: string[] }) {
  return (
    <section className="mt-4">
      <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{label}</h3>
      {items.length > 0 ? (
        <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-slate-800">
          {items.map((s, i) => (
            <li key={i}>{s}</li>
          ))}
        </ul>
      ) : (
        <p className="mt-1 text-xs italic text-slate-400">None.</p>
      )}
    </section>
  );
}

/**
 * The approved report, ready to copy: each text for the student with its own
 * Copy (the student's first name filled in), the cover summary to print, and the
 * rest of the report folded away for the teacher. One place, not the editor plus
 * a second copy of everything below it.
 */
export function ReportOutputs({ sections, info }: { sections: ReportSections; info: ReportOutputsInfo }) {
  // First name only: this text is written to the student and is copied straight
  // into Toddle, so it must read the same here as in the exported document.
  const firstName = firstNameOf(info.studentName);
  const rendered = injectNameSections(sections, firstName, info.pseudonym);
  const toddleComment = injectName(sections.feedbackComment, firstName, info.pseudonym);
  const toddleReport = injectName(sections.toddleReport ?? "", firstName, info.pseudonym);
  // The "Ask AI for practice" prompt: its own box and its own Copy. It never has a name in it.
  const gemPrompt = (sections.gemPrompt ?? "").trim();

  return (
    <div className="space-y-4">
      <div className="rounded-md border border-slate-200 p-4">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Toddle comment</h3>
          <CopyButton text={toddleComment} />
        </div>
        <p className="mt-2 whitespace-pre-wrap rounded bg-slate-50 p-3 text-sm text-slate-800">{toddleComment}</p>
        {info.recordLine}
      </div>

      {toddleReport.trim() && (
        <div className="rounded-md border border-indigo-200 p-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Student report comment (Toddle)</h3>
            <CopyButton text={toddleReport} />
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Longer, student-friendly version: intro plus what went well, what to work on, and next steps.
          </p>
          <p className="mt-2 whitespace-pre-wrap rounded bg-indigo-50/60 p-3 text-sm text-slate-800">{toddleReport}</p>
        </div>
      )}

      <PracticePromptBox prompt={gemPrompt} />

      <div className="rounded-md border border-slate-200 p-4 print:border-0">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">Cover summary</h3>
          <button
            type="button"
            onClick={() => window.print()}
            className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100 print:hidden"
          >
            Print
          </button>
        </div>
        {info.summary}
      </div>

      <details className="rounded-md border border-slate-200 p-4">
        <summary className="cursor-pointer font-semibold">
          Rest of the report
          <span className="ml-2 text-xs font-normal text-slate-600">
            data correlation, strengths, areas for improvement, steps — for you
          </span>
        </summary>
        <section className="mt-4">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Data Correlation (Internal Insight)
          </h3>
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-800">
            {rendered.dataCorrelation ?? (
              <span className="italic text-slate-400">
                No external data (MAP/CAT4) on file for this student.
                {info.classId !== null && (
                  <>
                    {" "}
                    <Link href={`/classes/${info.classId}#import`} className="underline underline-offset-2">
                      Import it on the class page
                    </Link>
                    .
                  </>
                )}
              </span>
            )}
          </p>
        </section>
        <Bullets label="Strengths" items={rendered.strengths} />
        <Bullets label="Areas for Improvement" items={rendered.areasForImprovement} />
        <Bullets label="Actionable Steps" items={rendered.actionableSteps} />
      </details>
    </div>
  );
}
