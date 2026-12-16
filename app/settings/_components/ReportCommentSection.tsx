"use client";

import { useActionState, useState } from "react";
import { SubmitButton } from "@/app/_components/SubmitButton";
import {
  learnLessonsAction,
  removeModelAction,
  saveCommentStyleAction,
  saveLessonsAction,
  type CommentStyleState,
  type LessonsState,
} from "../comment-actions";

/**
 * Settings → Report comment instructions: her own rules and example, editable;
 * the school's fixed rules shown beside them, not editable.
 */
export function ReportCommentSection({
  rules,
  example,
  fixedRules,
  defaultRules,
  defaultExample,
  models,
  modelsInPrompt,
  lessons,
}: {
  rules: string;
  example: string;
  fixedRules: string;
  defaultRules: string;
  defaultExample: string;
  /** Comments she marked as models, newest first. */
  models: { id: string; text: string; before?: string; className: string; semester: string }[];
  modelsInPrompt: number;
  lessons: string;
}) {
  const [state, action] = useActionState<CommentStyleState, FormData>(saveCommentStyleAction, {
    done: 0,
    error: null,
    note: null,
  });
  const [r, setR] = useState(rules);
  const [ex, setEx] = useState(example);
  const [changed, setChanged] = useState(false);
  // After a reset the page sends the defaults again; show them.
  const [seen, setSeen] = useState(state.done);
  if (state.done !== seen) {
    setSeen(state.done);
    setR(rules);
    setEx(example);
    setChanged(false);
  }
  const isDefault = r.trim() === defaultRules.trim() && ex.trim() === defaultExample.trim();
  const field = "mt-1 w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-[13px] leading-relaxed";

  return (
    <section id="report-comments" className="look-panel scroll-mt-4">
      <h2 className="text-lg font-medium">Report comment instructions</h2>
      <p className="mt-1 text-sm text-slate-600">
        How semester report comments are drafted (Classes → a class → Write report comments). Write the student as{" "}
        <code>{"{{NAME}}"}</code>; a name, or the word STUDENT, is replaced with it when you save. Changes apply to the
        next draft.
      </p>

      <div className="mt-4 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
        <p className="font-medium text-slate-800">Always applied (the school&rsquo;s rules and privacy; not editable)</p>
        <pre className="mt-1 whitespace-pre-wrap font-sans text-slate-700">{fixedRules}</pre>
      </div>

      <form action={action} className="mt-4 space-y-4">
        <label className="block text-sm font-medium text-slate-700">
          Your rules for how a comment is written
          <textarea
            name="rules"
            value={r}
            onChange={(e) => {
              setR(e.target.value);
              setChanged(true);
            }}
            rows={14}
            className={field}
          />
        </label>
        <label className="block text-sm font-medium text-slate-700">
          An example comment in your voice (the AI copies its tone and shape, not its content; leave empty for none)
          <textarea
            name="example"
            value={ex}
            onChange={(e) => {
              setEx(e.target.value);
              setChanged(true);
            }}
            rows={6}
            className={field}
          />
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <SubmitButton
            pendingLabel="Saving…"
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
          >
            Save instructions
          </SubmitButton>
          {state.error && <span className="text-sm text-red-700">{state.error}</span>}
          {state.note && !state.error && !changed && (
            <span role="status" className="text-sm font-medium text-emerald-700">
              {state.note}
            </span>
          )}
          {changed && <span className="text-sm text-amber-700">Unsaved changes</span>}
        </div>
      </form>
      {!isDefault && (
        <form action={action} className="mt-3">
          <input type="hidden" name="reset" value="1" />
          <SubmitButton
            pendingLabel="Resetting…"
            className="text-sm text-slate-600 underline underline-offset-2 hover:text-slate-900"
            onClick={(e) => {
              if (!window.confirm("Put back the default rules and example? Your own wording will be replaced.")) e.preventDefault();
            }}
          >
            Reset to the default
          </SubmitButton>
        </form>
      )}
      <Lessons lessons={lessons} pairs={models.filter((m) => m.before).length} />

      <div className="mt-6">
        <h3 className="font-medium">Your model comments ({models.length})</h3>
        <p className="mt-1 text-sm text-slate-600">
          Comments you marked &ldquo;Use as a model&rdquo; on the report comments page. The newest {modelsInPrompt} go
          into every draft, so new comments read like yours.
        </p>
        {models.length === 0 ? (
          <p className="mt-2 text-sm text-slate-500">None yet.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {models.map((m, i) => (
              <li key={m.id} className="rounded-md border border-slate-200 bg-white p-3 text-sm">
                <p className="text-xs text-slate-500">
                  {m.className} · {m.semester}
                  {i < modelsInPrompt ? " · used in drafts" : " · kept, not used (only the newest are)"}
                </p>
                <p className="mt-1 text-slate-800">{m.text}</p>
                {m.before && (
                  <details className="mt-1 text-xs text-slate-600">
                    <summary className="cursor-pointer">The draft you replaced (the app learns from the difference)</summary>
                    <p className="mt-1">{m.before}</p>
                  </details>
                )}
                <form action={removeModelAction.bind(null, m.id)} className="mt-1">
                  <SubmitButton pendingLabel="Removing…" className="text-xs text-red-700 underline underline-offset-2">
                    Remove
                  </SubmitButton>
                </form>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

const START: LessonsState = { done: 0, error: null, note: null };

/** What she changes in drafts: learnt from her rewrites by one AI pass, then hers to edit. */
function Lessons({ lessons, pairs }: { lessons: string; pairs: number }) {
  const [learnState, learn] = useActionState<LessonsState>(learnLessonsAction, START);
  const [saveState, save] = useActionState<LessonsState, FormData>(saveLessonsAction, START);
  const [text, setText] = useState(lessons);
  const [changed, setChanged] = useState(false);
  // A new list from the AI replaces what is in the box.
  const [seen, setSeen] = useState({ learn: learnState.done, save: saveState.done });
  if (learnState.done !== seen.learn || saveState.done !== seen.save) {
    if (learnState.done !== seen.learn) setText(lessons);
    setSeen({ learn: learnState.done, save: saveState.done });
    setChanged(false);
  }
  return (
    <div className="mt-6 rounded-md border border-slate-200 p-3">
      <h3 className="font-medium">What you change in drafts</h3>
      <p className="mt-1 text-sm text-slate-600">
        Learnt from your rewrites: each comment you brought in over an app draft is a before-and-after pair ({pairs}{" "}
        so far). One AI request reads them (names are {"{{NAME}}"}) and writes the list below, which every draft then
        follows. Edit it freely; empty it to stop using it.
      </p>
      <form action={learn} className="mt-2 flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel="Reading your rewrites… (up to a minute)"
          disabled={pairs < 2}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
        >
          {lessons ? "Learn again from my rewrites" : "Learn from my rewrites"}
        </SubmitButton>
        {pairs < 2 && <span className="text-sm text-slate-500">Needs at least two pairs.</span>}
        {learnState.error && <span className="text-sm text-red-700">{learnState.error}</span>}
        {learnState.note && !learnState.error && (
          <span role="status" className="text-sm font-medium text-emerald-700">
            {learnState.note}
          </span>
        )}
      </form>
      <form action={save} className="mt-3 space-y-2">
        <textarea
          name="lessons"
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setChanged(true);
          }}
          rows={8}
          placeholder="Nothing learnt yet."
          className="w-full rounded-md border border-slate-300 px-3 py-2 font-mono text-[13px] leading-relaxed"
        />
        <div className="flex items-center gap-3">
          <SubmitButton
            pendingLabel="Saving…"
            className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700"
          >
            Save list
          </SubmitButton>
          {saveState.note && !changed && (
            <span role="status" className="text-sm font-medium text-emerald-700">
              {saveState.note}
            </span>
          )}
          {saveState.error && <span className="text-sm text-red-700">{saveState.error}</span>}
          {changed && <span className="text-sm text-amber-700">Unsaved changes</span>}
        </div>
      </form>
    </div>
  );
}
