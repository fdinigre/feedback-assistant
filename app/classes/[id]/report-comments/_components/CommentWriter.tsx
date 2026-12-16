"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { SubmitButton } from "@/app/_components/SubmitButton";
import type { SemesterPicture } from "@/lib/report-comments/evidence";
import {
  checkComment,
  commentLength,
  COMMENT_MAX,
  COMMENT_MIN,
  GRADE_DESCRIPTORS,
  mypGrade,
  SELF_DIRECTION_SCALE,
} from "@/lib/report-comments/rules";
import { draftCommentAction, saveReportAction, setEnteredAction, setModelAction, type ReportFormState } from "../actions";

type Initial = {
  levels: Record<string, number>;
  grade: number | null;
  selfDirection: string | null;
  note: string;
  comment: string;
  enteredAt: string | null;
  /** Marked as a model for future drafts. */
  isModel: boolean;
  /** Nothing saved yet: the levels on screen are the app's suggestions. */
  fromSuggestions: boolean;
};

const START: ReportFormState = { done: 0, error: null };
const panel = "look-panel space-y-4";
const button = "rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700";
const quiet = "rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50";

/** "Saved ✓" once a save has finished, until the next change on the page. */
function Saved({ state, dirty }: { state: ReportFormState; dirty: boolean }) {
  if (state.error) return <span className="text-sm text-red-700">{state.error}</span>;
  return state.done > 0 && !dirty ? (
    <span role="status" className="text-sm font-medium text-emerald-700">
      Saved ✓
    </span>
  ) : null;
}

export function CommentWriter({
  classId,
  studentId,
  semester,
  shownName,
  picture,
  initial,
  preview,
  prevHref,
  nextHref,
}: {
  classId: number;
  studentId: number;
  semester: string;
  shownName: string;
  picture: SemesterPicture;
  initial: Initial;
  preview: string;
  prevHref: string | null;
  nextHref: string | null;
}) {
  const [levels, setLevels] = useState<Record<string, number>>(initial.levels);
  const [grade, setGrade] = useState<number | null>(initial.grade);
  const [selfDirection, setSelfDirection] = useState<string | null>(initial.selfDirection);
  const [note, setNote] = useState(initial.note);
  const [comment, setComment] = useState(initial.comment);
  const [dirty, setDirty] = useState(initial.fromSuggestions);
  const [copied, setCopied] = useState(false);

  const [saveState, saveAction] = useActionState(saveReportAction.bind(null, classId, studentId, semester), START);
  const [draftState, draftAction] = useActionState(draftCommentAction.bind(null, classId, studentId, semester), START);
  const entered = initial.enteredAt != null;
  const [enterState, enterAction] = useActionState(
    setEnteredAction.bind(null, classId, studentId, semester, !entered),
    START
  );

  const [modelState, modelAction] = useActionState(
    setModelAction.bind(null, classId, studentId, semester, !initial.isModel),
    START
  );
  // A finished save or draft leaves nothing unsaved; a new draft replaces the text.
  // Adjusted while rendering (not in an effect), as React recommends for state that follows other state.
  const [seen, setSeen] = useState({ save: 0, draft: 0, enter: 0, model: 0 });
  if (
    draftState.done !== seen.draft ||
    saveState.done !== seen.save ||
    enterState.done !== seen.enter ||
    modelState.done !== seen.model
  ) {
    if (draftState.done !== seen.draft && draftState.comment != null) setComment(draftState.comment);
    setSeen({ save: saveState.done, draft: draftState.done, enter: enterState.done, model: modelState.done });
    setDirty(false);
  }

  const change = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setDirty(true);
  };

  const hidden = (
    <>
      <input type="hidden" name="levels" value={JSON.stringify(levels)} />
      <input type="hidden" name="grade" value={grade ?? ""} />
      <input type="hidden" name="selfDirection" value={selfDirection ?? ""} />
      <input type="hidden" name="comment" value={comment} />
      <input type="hidden" name="note" value={note} />
    </>
  );

  const myp = picture.kind === "myp";
  const overall = myp ? mypGrade(["A", "B", "C", "D"].map((l) => levels[l] ?? null)) : null;
  const shownGrade = myp ? (overall?.grade ?? null) : grade;
  const checks = checkComment(comment, shownName);
  const length = commentLength(comment);
  const inRange = length >= COMMENT_MIN && length <= COMMENT_MAX;

  async function copy() {
    try {
      await navigator.clipboard.writeText(comment.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* 1. Criteria */}
      <section className={panel}>
        <div>
          <h3 className="text-xl font-semibold">{myp ? "MYP criteria grade" : "Grade"}</h3>
          <p className="mt-1 text-sm text-slate-600">
            {initial.fromSuggestions
              ? "Not saved yet: these are the app’s suggestions. "
              : ""}
            The suggestion is a best fit from this semester&rsquo;s marking, never an average; the final say is yours.
            {picture.gradedTasks > 0 &&
              ` ${picture.gradedTasks} marked task${picture.gradedTasks === 1 ? "" : "s"} this semester, ${picture.approvedTasks} with an approved report.`}
          </p>
        </div>

        {myp ? (
          <div className="divide-y divide-slate-200">
            {picture.criteria.map((c) => {
              const value = levels[c.letter];
              const s = c.suggestion;
              return (
                <div key={c.letter} className="grid gap-3 py-3 sm:grid-cols-[1fr_auto]">
                  <div>
                    <p className="font-medium">
                      Criterion {c.letter}: {c.name}
                    </p>
                    {c.points.length > 0 ? (
                      <ul className="mt-1 flex flex-wrap gap-1.5 text-xs">
                        {c.points.map((p, i) => (
                          <li
                            key={i}
                            title={p.provisional ? "Not reviewed yet" : undefined}
                            className={`rounded-full px-2 py-0.5 ${
                              p.provisional ? "border border-dashed border-amber-400 text-amber-800" : "bg-slate-100 text-slate-700"
                            }`}
                          >
                            {p.title}: <strong>{p.level}</strong>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    <p className="mt-1 text-sm text-slate-600">
                      {s.level != null ? (
                        <>
                          Suggested <strong>{s.level}</strong>. {s.reason}
                        </>
                      ) : (
                        s.reason
                      )}
                      {c.previous && ` Last semester: ${c.previous.level} (${c.previous.from}).`}
                    </p>
                  </div>
                  <div className="flex items-start gap-2">
                    {s.level != null && value !== s.level && (
                      <button
                        type="button"
                        className="rounded-md px-2 py-1 text-xs text-slate-600 underline underline-offset-2 hover:text-slate-900"
                        onClick={() => change(setLevels)({ ...levels, [c.letter]: s.level! })}
                      >
                        Use {s.level}
                      </button>
                    )}
                    <select
                      aria-label={`Criterion ${c.letter} level`}
                      value={value ?? ""}
                      onChange={(e) => {
                        const next = { ...levels };
                        if (e.target.value === "") delete next[c.letter];
                        else next[c.letter] = Number(e.target.value);
                        change(setLevels)(next);
                      }}
                      className="w-20 rounded-md border border-slate-300 px-2 py-1.5 text-center text-lg"
                    >
                      <option value="">–</option>
                      {[0, 1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                        <option key={n} value={n}>
                          {n}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="flex flex-wrap items-start gap-4">
            <select
              aria-label="Grade"
              value={grade ?? ""}
              onChange={(e) => change(setGrade)(e.target.value === "" ? null : Number(e.target.value))}
              className="w-20 rounded-md border border-slate-300 px-2 py-1.5 text-center text-lg"
            >
              <option value="">–</option>
              {[1, 2, 3, 4, 5, 6, 7].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
            {picture.dpGrade && (
              <p className="max-w-[60ch] text-sm text-slate-600">
                {picture.dpGrade.points.map((p) => `${p.title}: ${p.level}`).join(" · ") || "No marked tasks this semester."}{" "}
                {picture.dpGrade.suggestion.level != null && (
                  <>
                    Suggested <strong>{picture.dpGrade.suggestion.level}</strong>. {picture.dpGrade.suggestion.reason}
                  </>
                )}
              </p>
            )}
          </div>
        )}

        <div className="rounded-md bg-slate-50 p-3 text-sm">
          {shownGrade != null ? (
            <>
              <p className="font-semibold">
                Grade {shownGrade}
                {overall && <span className="font-normal text-slate-600"> (criteria total {overall.total} of 32)</span>}
              </p>
              <p className="mt-1 text-slate-600">{GRADE_DESCRIPTORS[shownGrade]}</p>
            </>
          ) : (
            <p className="text-slate-600">
              {myp ? "The grade appears once all four criteria have a level." : "Choose the grade."}
            </p>
          )}
        </div>
      </section>

      {/* 2. Self Direction */}
      <section className={panel}>
        <div>
          <h3 className="text-xl font-semibold">Self Direction</h3>
          <p className="mt-1 text-sm text-slate-600">
            One rating for the class, a best fit across the evidence. Level 4 means adaptable, not quiet compliance or
            grades.{" "}
            {picture.selfDirection.suggestion
              ? `From the last ${picture.selfDirection.used} observations, the app’s best fit is ${picture.selfDirection.suggestion}.`
              : `Not enough observations for a suggestion yet (${picture.selfDirection.used} on record, 3 needed).`}
          </p>
          {picture.selfDirection.risk && (
            <p className="mt-1 text-sm font-medium text-red-700">The recent evidence keeps landing on Dependent: the school asks for this pattern to be flagged.</p>
          )}
        </div>
        <div className="grid gap-2 sm:grid-cols-4" role="radiogroup" aria-label="Self Direction">
          {SELF_DIRECTION_SCALE.map((s) => {
            const on = selfDirection === s.level;
            return (
              <button
                key={s.level}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => change(setSelfDirection)(on ? null : s.level)}
                className={`rounded-md border p-3 text-left text-sm ${
                  on ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300 hover:bg-slate-50"
                }`}
              >
                <span className="block font-semibold">
                  {s.number} · {s.level}
                  {picture.selfDirection.suggestion === s.level && !on && (
                    <span className="ml-1 font-normal text-slate-500">(suggested)</span>
                  )}
                </span>
                <span className={on ? "text-slate-200" : "text-slate-600"}>{s.meaning}</span>
              </button>
            );
          })}
        </div>
        <details className="text-sm">
          <summary className="cursor-pointer text-slate-700">
            ATL evidence this semester ({picture.selfDirection.notes.length})
          </summary>
          {picture.selfDirection.notes.length === 0 ? (
            <p className="mt-2 text-slate-500">
              None this semester. Observations come from approved reports and the ones you add on the student page.
            </p>
          ) : (
            <ul className="mt-2 space-y-1.5">
              {picture.selfDirection.notes.map((n, i) => (
                <li key={i}>
                  <span className="font-medium">
                    {n.skill}, {n.level}
                  </span>{" "}
                  <span className="text-slate-500">({n.where})</span>: {n.note.split("{{NAME}}").join(shownName)}
                </li>
              ))}
            </ul>
          )}
        </details>
      </section>

      {/* 3. Comment */}
      <section className={panel}>
        <div>
          <h3 className="text-xl font-semibold">Teacher comment</h3>
          <p className="mt-1 text-sm text-slate-600">
            Drafted from your levels and Self-Direction rating above, the approved feedback, strands, recurring targets,
            mistakes and next steps on file. Check it matches what you know of the student before it goes out.
          </p>
        </div>

        <label className="block text-sm font-medium text-slate-700">
          Anything to add, in your words (optional)
          <textarea
            value={note}
            onChange={(e) => change(setNote)(e.target.value)}
            rows={2}
            placeholder="e.g. asks good questions in class; missed two weeks in October; leads group work. No names of other students."
            className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm font-normal"
          />
        </label>

        <form action={draftAction} className="flex flex-wrap items-center gap-3">
          {hidden}
          <SubmitButton pendingLabel="Writing the draft… (up to a minute)" className={button}>
            {comment.trim() ? "Write a new draft" : "Write a draft"}
          </SubmitButton>
          {draftState.error ? (
            <span className="text-sm text-red-700">{draftState.error}</span>
          ) : draftState.done > 0 ? (
            <span role="status" className="text-sm font-medium text-emerald-700">
              Draft written and saved ✓
            </span>
          ) : null}
        </form>
        {draftState.warnings && draftState.warnings.length > 0 && (
          <p className="text-xs text-amber-800">A name came back in the draft and was taken out before it reached this page.</p>
        )}

        <div>
          <textarea
            value={comment}
            onChange={(e) => change(setComment)(e.target.value)}
            rows={8}
            aria-label="Teacher comment"
            placeholder="Write a draft, or type the comment here."
            className="w-full rounded-md border border-slate-300 px-3 py-2 text-[15px] leading-relaxed"
          />
          <div className="mt-1 flex flex-wrap items-center justify-between gap-2">
            <span className={`text-sm font-semibold ${inRange ? "text-emerald-700" : "text-red-700"}`}>
              {length} / {COMMENT_MAX} characters {length < COMMENT_MIN && `(at least ${COMMENT_MIN})`}
            </span>
            <button type="button" onClick={copy} disabled={!comment.trim()} className={`${quiet} disabled:opacity-50`}>
              {copied ? "Copied ✓" : "Copy comment"}
            </button>
          </div>
          {comment.trim() && (
            <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
              {checks.map((c) => (
                <li key={c.label} className={c.ok ? "text-slate-600" : "font-medium text-red-700"}>
                  {c.ok ? "✓" : "✗"} {c.label}
                </li>
              ))}
              <li className="text-slate-500">Yours to judge: balance of ATL and subject, actionable, true to the student</li>
            </ul>
          )}
        </div>
      </section>

      {/* Save, entered, next */}
      <div className="look-panel flex flex-wrap items-center gap-3">
        <form action={saveAction} className="flex items-center gap-3">
          {hidden}
          <SubmitButton pendingLabel="Saving…" className={button}>
            Save
          </SubmitButton>
          <Saved state={saveState} dirty={dirty} />
        </form>
        <form action={enterAction} className="flex items-center gap-3">
          {hidden}
          <SubmitButton pendingLabel="Saving…" className={quiet}>
            {entered ? "Entered in Toddle ✓ (undo)" : "Save and mark as entered in Toddle"}
          </SubmitButton>
          <Saved state={enterState} dirty={dirty} />
        </form>
        <form action={modelAction} className="flex items-center gap-3">
          {hidden}
          <SubmitButton
            pendingLabel="Saving…"
            disabled={!comment.trim()}
            className={quiet}
          >
            {initial.isModel ? "Model for future drafts ✓ (remove)" : "Save and use as a model for future drafts"}
          </SubmitButton>
          {modelState.error ? <span className="text-sm text-red-700">{modelState.error}</span> : <Saved state={modelState} dirty={dirty} />}
        </form>
        {dirty && <span className="text-sm text-amber-700">Unsaved changes</span>}
        <span className="ml-auto flex gap-2">
          {prevHref && (
            <Link href={prevHref} className={quiet}>
              ← Previous
            </Link>
          )}
          {nextHref && (
            <Link href={nextHref} className={quiet}>
              Next student →
            </Link>
          )}
        </span>
      </div>

      <details className="look-panel text-sm">
        <summary className="cursor-pointer font-medium text-slate-700">What the AI is given (as last saved)</summary>
        <p className="mt-2 text-slate-600">
          The student appears only as {"{{NAME}}"}. Before anything is sent, the app checks the text for every name on
          the class list and stops if it finds one.
        </p>
        <pre className="mt-2 max-h-96 overflow-auto whitespace-pre-wrap rounded-md bg-slate-50 p-3 text-xs">{preview}</pre>
      </details>
    </div>
  );
}
