"use client";

import { useActionState, useState } from "react";
import { NotesForm } from "./NotesForm";
import {
  saveVersionKeyTextAction,
  saveVersionsAction,
  uploadVersionKeyAction,
  uploadVersionPaperAction,
  type VersionKeyState,
  type VersionPaperState,
  type VersionsFormState,
} from "@/lib/assessment/version-actions";
import { tooLargeMessage } from "@/lib/assessment/upload-limits";

/**
 * Versions of one points test (A, B, C): the same questions and points on every
 * paper, some items different. Off unless the teacher turns it on.
 */
export function TestVersions({
  assessmentId,
  versions,
  hasBlankTest,
}: {
  assessmentId: number;
  versions: { label: string; hasPaper: boolean; key: string }[];
  hasBlankTest: boolean;
}) {
  const [state, formAction, pending] = useActionState<VersionsFormState, FormData>(saveVersionsAction, { error: null });
  const [open, setOpen] = useState(versions.length > 0);
  const on = versions.length > 0;

  return (
    <div>
      <p className="mt-1 text-sm text-slate-600">
        For a test printed in versions (for example A, B and C) that share their question numbers and points
        but differ in some items, such as the multiple choice. Every version stays in this one assessment:
        each paper is marked against its own version&rsquo;s key.
      </p>
      {!on && !open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="mt-3 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-50"
        >
          This test has versions
        </button>
      )}
      {(on || open) && (
        <form action={formAction} className="mt-3 flex flex-wrap items-center gap-3">
          <input type="hidden" name="assessmentId" value={assessmentId} />
          <label className="text-sm text-slate-700">
            Versions, as printed on the papers{" "}
            <input
              name="labels"
              defaultValue={on ? versions.map((v) => v.label).join(", ") : "A, B, C"}
              className="ml-1 w-40 rounded-md border border-slate-300 px-2 py-1 text-sm"
            />
          </label>
          <button
            type="submit"
            disabled={pending}
            className="rounded-md bg-slate-800 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:bg-slate-300"
          >
            {on ? "Save versions" : "Turn on versions"}
          </button>
          {on && (
            <button
              type="submit"
              name="off"
              value="1"
              disabled={pending}
              className="text-sm text-slate-600 underline hover:text-slate-900"
            >
              Turn versions off
            </button>
          )}
          {!on && (
            <button type="button" onClick={() => setOpen(false)} className="text-sm text-slate-600 underline">
              Cancel
            </button>
          )}
        </form>
      )}
      {state.error && <p className="mt-2 text-sm text-red-600">{state.error}</p>}

      {on && (
        <ul className="mt-4 space-y-3">
          {versions.map((v, i) => (
            <li key={v.label} className="rounded-md border border-slate-200 bg-white p-3">
              <p className="text-sm font-medium text-slate-900">Version {v.label}</p>
              {i === 0 ? (
                <p className={`mt-1 text-sm ${hasBlankTest ? "text-emerald-700" : "text-slate-600"}`}>
                  {hasBlankTest
                    ? "Its paper is the blank test above; the questions are read from it."
                    : "Upload it as the blank test above; the questions are read from it."}
                </p>
              ) : (
                <VersionPaperUpload assessmentId={assessmentId} label={v.label} hasPaper={v.hasPaper} />
              )}
              <VersionKey assessmentId={assessmentId} label={v.label} keyText={v.key} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function VersionPaperUpload({ assessmentId, label, hasPaper }: { assessmentId: number; label: string; hasPaper: boolean }) {
  const [state, formAction, pending] = useActionState<VersionPaperState, FormData>(uploadVersionPaperAction, {
    error: null,
  });
  const [tooLarge, setTooLarge] = useState<string | null>(null);
  return (
    <>
      <p className={`mt-1 text-sm ${hasPaper ? "text-emerald-700" : "text-slate-600"}`}>
        {hasPaper
          ? "Blank paper uploaded. Upload again to replace it."
          : "Upload this version's blank paper, so its answer key can be proposed."}
      </p>
      <form action={formAction} className="mt-2 flex flex-wrap items-center gap-3">
        <input type="hidden" name="assessmentId" value={assessmentId} />
        <input type="hidden" name="label" value={label} />
        <input
          type="file"
          name="paper"
          accept=".pdf,.docx"
          required
          onChange={(e) => {
            const file = e.target.files?.[0];
            setTooLarge(file ? tooLargeMessage(file) : null);
          }}
          className="text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-white hover:file:bg-slate-700"
        />
        <button
          type="submit"
          disabled={pending || tooLarge !== null}
          className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {pending ? "Uploading…" : "Upload"}
        </button>
      </form>
      {tooLarge && <p className="mt-2 text-sm text-red-600">{tooLarge}</p>}
      {state.error && <p className="mt-2 text-sm text-red-600">{state.error}</p>}
    </>
  );
}

/** One version's own answer key: upload the file, or type and edit it in the box. */
function VersionKey({ assessmentId, label, keyText }: { assessmentId: number; label: string; keyText: string }) {
  const [state, formAction, pending] = useActionState<VersionKeyState, FormData>(uploadVersionKeyAction, {
    error: null,
  });
  const [tooLarge, setTooLarge] = useState<string | null>(null);
  return (
    <div className="mt-3 border-t border-slate-100 pt-3">
      <p className="text-sm font-medium text-slate-800">Version {label} answer key (optional)</p>
      <p className="mt-0.5 text-xs text-slate-500">
        Upload your key for this version (PDF or Word). &ldquo;Propose answer key&rdquo; below follows it for this
        version&rsquo;s questions, and the grader reads it for Version {label} papers only.
      </p>
      <form action={formAction} className="mt-2 flex flex-wrap items-center gap-3">
        <input type="hidden" name="assessmentId" value={assessmentId} />
        <input type="hidden" name="label" value={label} />
        <input
          type="file"
          name="key"
          accept=".pdf,.docx"
          required
          onChange={(e) => {
            const file = e.target.files?.[0];
            setTooLarge(file ? tooLargeMessage(file) : null);
          }}
          className="text-sm text-slate-700 file:mr-3 file:rounded-md file:border-0 file:bg-slate-800 file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-white hover:file:bg-slate-700"
        />
        <button
          type="submit"
          disabled={pending || tooLarge !== null}
          className="rounded-md bg-blue-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-slate-300"
        >
          {pending ? "Reading…" : "Upload key"}
        </button>
      </form>
      {pending && <p className="mt-1 text-xs text-slate-500">A PDF is read with AI and can take a minute.</p>}
      {tooLarge && <p className="mt-2 text-sm text-red-600">{tooLarge}</p>}
      {state.error && <p className="mt-2 text-sm text-red-600">{state.error}</p>}
      {state.error === null && state.chars != null && (
        <p className="mt-2 text-sm text-emerald-700">
          Read the key into the box below ({state.chars.toLocaleString()} characters). Check it, then propose the answer key.
        </p>
      )}
      <div className="mt-2">
        <NotesForm
          key={keyText}
          action={saveVersionKeyTextAction.bind(null, assessmentId, label)}
          defaultValue={keyText}
          rows={4}
          placeholder={`Version ${label}'s key, uploaded or typed`}
        />
      </div>
    </div>
  );
}
