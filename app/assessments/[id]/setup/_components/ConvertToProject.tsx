"use client";

import { useActionState } from "react";
import { convertToProjectAction, type ConvertProjectState } from "@/lib/assessment/actions";

const initialState: ConvertProjectState = { error: null };

/**
 * For a task set up as a test before projects existed: makes it a project in
 * place. Confirmed first, because its questions and their marks go.
 */
export function ConvertToProject({ assessmentId, questionCount }: { assessmentId: number; questionCount: number }) {
  const [state, formAction, pending] = useActionState(convertToProjectAction.bind(null, assessmentId), initialState);
  return (
    <details className="mt-3 rounded-md border border-slate-200 bg-white p-4">
      <summary className="cursor-pointer text-sm font-medium text-slate-900">
        Change to a project handed in as files
      </summary>
      <p className="mt-2 text-sm text-slate-700">
        The files are read as typed (no transcription), the spreadsheets are checked for live formulas,
        and each criterion — A included — is judged on its descriptors with no answer key. The task
        documents, descriptors, students&apos; files and any levels you set are kept;
        {questionCount > 0
          ? ` the ${questionCount} question${questionCount === 1 ? "" : "s"} below and their marks go.`
          : " there are no questions to remove."}{" "}
        The database is backed up first.
      </p>
      <form
        action={formAction}
        onSubmit={(e) => {
          if (!window.confirm("Make this assessment a project? Its questions and their marks are removed (a backup is saved first).")) {
            e.preventDefault();
          }
        }}
        className="mt-3 flex flex-wrap items-center gap-3"
      >
        <button
          type="submit"
          disabled={pending}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50"
        >
          {pending ? "Converting…" : "Make it a project"}
        </button>
        {state.error && <span className="text-sm text-red-700">{state.error}</span>}
        {state.done && <span className="text-sm text-emerald-800">{state.done}</span>}
      </form>
    </details>
  );
}
