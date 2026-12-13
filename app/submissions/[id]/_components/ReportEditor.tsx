"use client";

import { SavedNote } from "@/app/_components/SavedNote";
import { useLayoutEffect, useRef, useState } from "react";
import { ReportOutputs, type ReportOutputsInfo } from "./ReportOutputs";
import type { ReportSections, ReportStatus } from "@/lib/types";
import { ATL_LEVELS, EVIDENCEABLE_CLUSTERS } from "@/lib/atl/rubric";
import { MAX_STEPS, STEP_STATUSES, STEP_STATUS_LABEL } from "@/lib/report/steps";

/**
 * A textarea that is always exactly as tall as what it holds.
 *
 * These boxes carry whole paragraphs of feedback, and a fixed row count meant
 * reading each bullet by scrolling inside a two-line window — with no way to see
 * a point in full, let alone compare it with the next one.
 */
function AutoTextarea({
  value,
  onChange,
  minRows = 2,
  className = "",
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  minRows?: number;
  className?: string;
  placeholder?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  // Measured after layout and before paint, so the box never flashes at the
  // wrong height — including when the text is replaced by a fresh generation.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    // scrollHeight covers content + padding. These boxes are border-box, so the
    // border has to be added back or the last line is clipped by a pixel or two.
    const style = getComputedStyle(el);
    const border =
      style.boxSizing === "border-box"
        ? parseFloat(style.borderTopWidth) + parseFloat(style.borderBottomWidth)
        : 0;
    el.style.height = `${el.scrollHeight + border}px`;
  }, [value]);

  return (
    <textarea
      ref={ref}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      rows={minRows}
      placeholder={placeholder}
      // The height is driven by the content, so neither a scrollbar nor a drag
      // handle has anything to do.
      style={{ overflow: "hidden", resize: "none" }}
      className={className}
    />
  );
}

function wordCount(text: string): number {
  return text.trim().length === 0 ? 0 : text.trim().split(/\s+/).length;
}

function EditableList({
  label,
  items,
  onChange,
}: {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
}) {
  return (
    <div>
      <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{label}</h3>
      <div className="mt-2 space-y-2">
        {items.map((item, i) => (
          <div key={i} className="flex gap-2">
            <AutoTextarea
              value={item}
              onChange={(value) => {
                const next = [...items];
                next[i] = value;
                onChange(next);
              }}
              className="flex-1 rounded border border-slate-300 px-2 py-1.5 text-sm"
            />
            <button
              type="button"
              onClick={() => onChange(items.filter((_, idx) => idx !== i))}
              className="shrink-0 rounded border border-slate-300 px-2 py-1 text-xs text-slate-500 hover:bg-slate-100"
            >
              Remove
            </button>
          </div>
        ))}
        {items.length === 0 && (
          <p className="text-xs italic text-slate-400">No items yet.</p>
        )}
        <button
          type="button"
          onClick={() => onChange([...items, ""])}
          className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
        >
          + Add bullet
        </button>
      </div>
    </div>
  );
}

export function ReportEditor({
  sections,
  onChange,
  onSave,
  saving,
  saveFailed,
  onApprove,
  approving,
  status,
  outputs,
}: {
  sections: ReportSections;
  onChange: (sections: ReportSections) => void;
  onSave: () => void;
  saving: boolean;
  /** The last save did not go through; no "Saved" is shown for it. */
  saveFailed?: boolean;
  onApprove: () => void;
  approving: boolean;
  status: ReportStatus | null;
  /** Once approved, the report is shown ready to copy instead of as an editor (Edit reopens it). */
  outputs?: ReportOutputsInfo;
}) {
  const [editing, setEditing] = useState(false);
  const showOutputs = status === "approved" && !!outputs && !editing;
  const words = wordCount(sections.feedbackComment);
  const wordsOutOfRange = words > 0 && (words < 60 || words > 100);

  return (
    // Anchored: "still a draft" warnings elsewhere link straight here.
    <div id="report" className="scroll-mt-4 space-y-5 rounded-lg border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">Report</h2>
        <div className="flex items-center gap-2">
        {status === "approved" && outputs && (
          <button
            type="button"
            onClick={() => {
              if (editing) onSave();
              setEditing(!editing);
            }}
            disabled={saving}
            className="rounded-md border border-slate-300 px-3 py-1 text-xs font-medium hover:bg-slate-100 disabled:opacity-50"
          >
            {editing ? (saving ? "Saving…" : "Save and close") : "Edit"}
          </button>
        )}
        {status && (
          <span
            className={`rounded px-2 py-0.5 text-xs font-semibold uppercase ${
              status === "approved"
                ? "bg-emerald-100 text-emerald-700"
                : "bg-slate-100 text-slate-600"
            }`}
          >
            {status}
          </span>
        )}
        </div>
      </div>

      {showOutputs && outputs ? (
        <>
          {saveFailed && (
            <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Your last change was not saved. Click Edit, then Save and close again.
            </p>
          )}
          <ReportOutputs sections={sections} info={outputs} />
        </>
      ) : (
      <>

      {/* For the teacher only, and empty for a student with no external data: one click away. */}
      <details>
        <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-slate-500">
          Data Correlation (Internal Insight)
          <span className="ml-2 text-xs font-normal normal-case tracking-normal text-slate-600">
            {sections.dataCorrelation ? "written — for you only" : "nothing on file"}
          </span>
        </summary>
        <AutoTextarea
          value={sections.dataCorrelation ?? ""}
          onChange={(value) =>
            onChange({ ...sections, dataCorrelation: value === "" ? null : value })
          }
          minRows={3}
          placeholder="No external data (MAP/CAT4) on file for this student."
          className="mt-2 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
        />
      </details>

      <EditableList
        label="Strengths"
        items={sections.strengths}
        onChange={(items) => onChange({ ...sections, strengths: items })}
      />
      <EditableList
        label="Areas for Improvement"
        items={sections.areasForImprovement}
        onChange={(items) => onChange({ ...sections, areasForImprovement: items })}
      />
      <EditableList
        label="Actionable Steps"
        items={sections.actionableSteps}
        onChange={(items) => onChange({ ...sections, actionableSteps: items })}
      />

      <div>
        <div className="flex items-baseline justify-between">
          <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Feedback Comment (Toddle)
          </h3>
          <span className={`text-xs ${wordsOutOfRange ? "font-semibold text-amber-600" : "text-slate-400"}`}>
            {words} words
          </span>
        </div>
        <AutoTextarea
          value={sections.feedbackComment}
          onChange={(value) => onChange({ ...sections, feedbackComment: value })}
          minRows={4}
          className={`mt-2 w-full rounded border px-2 py-1.5 text-sm ${
            wordsOutOfRange ? "border-amber-400 bg-amber-50" : "border-slate-300"
          }`}
        />
        {wordsOutOfRange && (
          <p className="mt-1 text-xs text-amber-700">
            Outside the usual 60–100 word range — double check before approving.
          </p>
        )}
      </div>

      {/* The student's open next steps from earlier reports, checked against this
          paper. Approving the report is what moves a "Shown" step to Done. */}
      {(sections.stepChecks ?? []).length > 0 && (
        <details className="rounded-md border border-slate-200 bg-slate-50 p-3" open>
          <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-slate-500">
            Earlier next steps, checked against this paper
            <span className="ml-2 text-xs font-normal normal-case tracking-normal text-slate-600">yours, not the student&rsquo;s</span>
          </summary>
          <ul className="mt-2 space-y-2">
            {(sections.stepChecks ?? []).map((check, i) => (
              <li key={check.key} className="flex flex-wrap items-start gap-2 text-sm">
                <select
                  value={check.status}
                  onChange={(e) =>
                    onChange({
                      ...sections,
                      stepChecks: (sections.stepChecks ?? []).map((c, k) =>
                        k === i ? { ...c, status: e.target.value as (typeof STEP_STATUSES)[number] } : c
                      ),
                    })
                  }
                  className="rounded border border-slate-300 px-2 py-1 text-sm"
                >
                  {STEP_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {STEP_STATUS_LABEL[status]}
                    </option>
                  ))}
                </select>
                <span className="min-w-0 flex-1">
                  <span className="text-slate-800">{check.text ?? "An earlier step"}</span>
                  {check.note && <span className="block text-xs text-slate-600">{check.note}</span>}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">
            &ldquo;Shown&rdquo; closes the step on the student&rsquo;s page once this report is approved; the others keep it open.
          </p>
        </details>
      )}
      {sections.actionableSteps.length > MAX_STEPS && (
        <p className="text-xs text-amber-700">
          More than {MAX_STEPS} next steps: only the first {MAX_STEPS} are carried onto the student&rsquo;s running list.
        </p>
      )}

      {/* The comment above carries one ATL skill in ordinary words. This says
          which, so it is reportable later — and it is never shown to the
          student, which is why the evidence line can be blunt. */}
      <details className="rounded-md border border-slate-200 bg-slate-50 p-3">
        <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-slate-500">
          Approach to learning
          <span className="ml-2 text-xs font-normal normal-case tracking-normal text-slate-600">
            {sections.atlFocus ? "recorded — yours, not the student’s" : "nothing recorded — yours, not the student’s"}
          </span>
        </summary>
        {sections.atlFocus ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
            <span className="rounded bg-slate-200 px-2 py-0.5 font-medium">
              {sections.atlFocus.cluster}
            </span>
            <select
              value={sections.atlFocus.level}
              onChange={(e) =>
                onChange({
                  ...sections,
                  atlFocus: { ...sections.atlFocus!, level: e.target.value },
                })
              }
              className="rounded border border-slate-300 px-2 py-1 text-sm"
            >
              {ATL_LEVELS.map((level) => (
                <option key={level} value={level}>
                  {level}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => onChange({ ...sections, atlFocus: null })}
              className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
            >
              Clear
            </button>
            {sections.atlFocus.evidence && (
              <p className="w-full text-xs leading-relaxed text-slate-600">
                {sections.atlFocus.evidence}
              </p>
            )}
          </div>
        ) : (
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <p className="text-sm text-slate-500">
              Nothing recorded for this paper.
            </p>
            {EVIDENCEABLE_CLUSTERS.map((cluster) => (
              <button
                key={cluster}
                type="button"
                onClick={() =>
                  onChange({
                    ...sections,
                    atlFocus: { cluster, level: "Independent", evidence: "" },
                  })
                }
                className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
              >
                + {cluster}
              </button>
            ))}
          </div>
        )}
      </details>

      {/* The through line: one Self-Management note per summative. An observation
          for the teacher's best-fit judgement, never a grade and never shown to
          the student. */}
      {sections.atlFocus?.cluster !== "Self-Management" && (
        <details className="rounded-md border border-slate-200 bg-slate-50 p-3">
          <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-slate-500">
            Self-Management note
            <span className="ml-2 text-xs font-normal normal-case tracking-normal text-slate-600">
              {sections.atlSelfManagement ? "recorded — yours, not the student’s" : "nothing recorded — yours, not the student’s"}
            </span>
          </summary>
          {sections.atlSelfManagement ? (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-sm">
              <span className="text-slate-600">This paper points to</span>
              <select
                value={sections.atlSelfManagement.level}
                onChange={(e) => onChange({ ...sections, atlSelfManagement: { ...sections.atlSelfManagement!, level: e.target.value } })}
                className="rounded border border-slate-300 px-2 py-1 text-sm"
              >
                {ATL_LEVELS.map((level) => (
                  <option key={level} value={level}>
                    {level}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => onChange({ ...sections, atlSelfManagement: null })}
                className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
              >
                Clear
              </button>
              <AutoTextarea
                value={sections.atlSelfManagement.evidence}
                onChange={(value) => onChange({ ...sections, atlSelfManagement: { ...sections.atlSelfManagement!, evidence: value } })}
                minRows={1}
                className="w-full"
                placeholder="What on this paper shows it (for you only)"
              />
            </div>
          ) : (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <p className="text-sm text-slate-500">Nothing recorded for this paper.</p>
              <button
                type="button"
                onClick={() => onChange({ ...sections, atlSelfManagement: { level: "Independent", evidence: "" } })}
                className="rounded border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
              >
                + Add a note
              </button>
            </div>
          )}
        </details>
      )}

      <div className="rounded-md border border-indigo-200 bg-indigo-50/60 p-3">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">
          Student report comment (Toddle)
        </h3>
        <p className="mt-1 text-xs text-slate-500">
          Longer, plain-language version for the student: a short intro plus what went well, what to
          work on, and next steps. Once approved, it is shown here ready to copy, with the student&rsquo;s
          name filled in.
        </p>
        <AutoTextarea
          value={sections.toddleReport ?? ""}
          onChange={(value) => onChange({ ...sections, toddleReport: value })}
          minRows={6}
          placeholder="Generate the report to fill this in, or write it yourself."
          className="mt-2 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
        />
        {/* Only for classes that have "Ask AI for practice" on (class page, Reports). */}
        {sections.gemPrompt?.trim() && (
        <details className="mt-4">
          <summary className="cursor-pointer text-sm font-semibold uppercase tracking-wide text-slate-500">
            Ask AI for practice
            <span className="ml-2 text-xs font-normal normal-case tracking-normal text-slate-600">
              written — copied on its own
            </span>
          </summary>
        <p className="mt-1 text-xs text-slate-500">
          In the student&rsquo;s own voice, for them to paste into their AI study helper: practice like
          the parts they got wrong, one item per next step. It is copied separately from the Toddle comment,
          and never holds a name. Turn it on or off for a class on the class page, under Reports.
        </p>
        <AutoTextarea
          value={sections.gemPrompt ?? ""}
          onChange={(value) => onChange({ ...sections, gemPrompt: value })}
          minRows={6}
          placeholder="Empty it to send no practice prompt for this student."
          className="mt-2 w-full rounded border border-slate-300 px-2 py-1.5 text-sm"
        />
        </details>
        )}
      </div>

      <div className="flex items-center gap-3 border-t border-slate-100 pt-4">
        <button
          type="button"
          onClick={onSave}
          disabled={saving}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50"
        >
          {saving ? "Saving…" : status === "approved" ? "Save changes" : "Save draft"}
        </button>
        <SavedNote pending={saving} error={saveFailed} />
        <button
          type="button"
          onClick={onApprove}
          disabled={approving || status === "approved"}
          className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          {status === "approved"
            ? "Approved"
            : approving
              ? "Approving…"
              : "Approve report"}
        </button>
        {status !== "approved" && (
          <span className="text-sm text-slate-600">
            Approving records every mark and level on this paper as yours.
          </span>
        )}
      </div>
      </>
      )}
    </div>
  );
}
