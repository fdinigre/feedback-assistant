"use client";

import { useActionState, useEffect, useRef } from "react";

import { SubmitButton } from "@/app/_components/SubmitButton";
import {
  deleteCategoryAction,
  saveCategoryAction,
  suggestCategoriesAction,
  type CategoryState,
  type SuggestState,
} from "./actions";

type Category = {
  id: string;
  name: string;
  about: "maths" | "question";
  definition: string;
  notThis: string;
};

const field = "w-full rounded-md border border-slate-300 px-3 py-1.5 text-sm";
const label = "block text-xs font-medium text-slate-600";

function Fields({ category }: { category?: Category }) {
  return (
    <div className="grid gap-3">
      <label className={label}>
        Name, as you would say it to a student
        <input name="name" required defaultValue={category?.name ?? ""} className={`mt-1 ${field}`} />
      </label>
      <label className={label}>
        What counts as this
        <textarea name="definition" rows={2} defaultValue={category?.definition ?? ""} className={`mt-1 ${field}`} />
      </label>
      <label className={label}>
        The nearest thing that is not this (keeps two kinds from overlapping)
        <textarea name="notThis" rows={2} defaultValue={category?.notThis ?? ""} className={`mt-1 ${field}`} />
      </label>
      <label className={label}>
        What went wrong
        <select name="about" defaultValue={category?.about ?? "maths"} className={`mt-1 ${field}`}>
          <option value="maths">The subject work itself (method, knowledge, accuracy)</option>
          <option value="question">The answer does not do what the question asked</option>
        </select>
      </label>
    </div>
  );
}

/** One kind of mistake on the list, or a suggestion waiting: edit and save, or remove. */
export function CategoryCard({ category, suggested }: { category: Category; suggested?: boolean }) {
  const [state, action] = useActionState<CategoryState, FormData>(saveCategoryAction.bind(null, category.id), {
    saved: 0,
    error: null,
  });
  const body = (
    <>
      <form action={action}>
        <Fields category={category} />
        <div className="mt-3 flex flex-wrap items-center gap-3">
          <SubmitButton
            pendingLabel="Saving…"
            className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
          >
            {suggested ? "Add to my list" : "Save"}
          </SubmitButton>
          {state.saved > 0 && !state.error && (
            <span role="status" className="text-sm font-medium text-emerald-700">
              Saved ✓
            </span>
          )}
          {state.error && <span className="text-sm text-red-700">{state.error}</span>}
        </div>
      </form>
      <form
        action={deleteCategoryAction.bind(null, category.id)}
        className="mt-2"
        onSubmit={(e) => {
          if (
            !suggested &&
            !window.confirm(`Remove "${category.name}"? Mistakes already sorted under it are un-sorted.`)
          ) {
            e.preventDefault();
          }
        }}
      >
        <SubmitButton pendingLabel="Removing…" className="text-xs text-slate-600 underline underline-offset-2 hover:text-slate-900">
          {suggested ? "Dismiss this suggestion" : "Remove"}
        </SubmitButton>
      </form>
    </>
  );
  // A suggestion is shown open, to be read and decided on. A kind already on the
  // list shows its name and meaning, and opens to be reworded.
  if (suggested) return <li className="rounded-lg border border-amber-200 bg-white p-4">{body}</li>;
  return (
    <li className="rounded-lg border border-slate-200 bg-white">
      <details>
        <summary className="cursor-pointer px-4 py-3">
          <span className="text-[15px] font-medium">{category.name}</span>
          <span className="ml-2 text-xs text-slate-500">Edit</span>
          {category.definition && <span className="mt-0.5 block text-sm text-slate-600">{category.definition}</span>}
        </summary>
        <div className="border-t border-slate-200 p-4">{body}</div>
      </details>
    </li>
  );
}

/** A blank form for a kind of mistake the teacher writes herself. */
export function NewCategoryForm() {
  const [state, action] = useActionState<CategoryState, FormData>(saveCategoryAction.bind(null, null), {
    saved: 0,
    error: null,
  });
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.saved > 0 && !state.error) form.current?.reset();
  }, [state.saved, state.error]);
  return (
    <form ref={form} action={action} className="rounded-lg border border-dashed border-slate-300 bg-white p-4">
      <Fields />
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <SubmitButton
          pendingLabel="Adding…"
          className="rounded-md bg-slate-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-slate-700"
        >
          Add to my list
        </SubmitButton>
        {state.saved > 0 && !state.error && (
          <span role="status" className="text-sm font-medium text-emerald-700">
            Added ✓
          </span>
        )}
        {state.error && <span className="text-sm text-red-700">{state.error}</span>}
      </div>
    </form>
  );
}

/** Has the AI read the marking on file and suggest kinds of mistake. */
export function SuggestButton() {
  const [state, action] = useActionState<SuggestState>(suggestCategoriesAction, { added: null, error: null });
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <SubmitButton
        pendingLabel="Reading your marking… (about a minute)"
        className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-800 hover:bg-slate-100"
      >
        Suggest kinds of mistake from my marking
      </SubmitButton>
      {state.error && <span className="max-w-[60ch] text-sm text-amber-800">{state.error}</span>}
      {!state.error && state.added != null && (
        <span role="status" className="text-sm font-medium text-emerald-700">
          {state.added} suggested ✓ They are waiting below.
        </span>
      )}
    </form>
  );
}
