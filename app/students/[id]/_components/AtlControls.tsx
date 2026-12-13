"use client";

import { useState, useTransition } from "react";
import { ATL_CLUSTERS, ATL_LEVELS } from "@/lib/atl/rubric";
import { addAtlObservationAction, decideSelfDirectionAction, deleteAtlObservationAction } from "../actions";

/** The teacher's decision on the one Self-Direction level, beside the app's suggestion. */
export function AtlDecision({ studentId, decided, suggested }: { studentId: number; decided: string | null; suggested: string | null }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const set = (level: string | null) =>
    startTransition(async () => {
      const res = await decideSelfDirectionAction(studentId, level);
      setError(res.error);
    });
  return (
    <span className="flex flex-wrap items-center gap-2 text-sm">
      <label className="text-slate-600" htmlFor={`sd-${studentId}`}>
        Your decision
      </label>
      <select
        id={`sd-${studentId}`}
        value={decided ?? ""}
        disabled={pending}
        onChange={(e) => set(e.target.value || null)}
        className="rounded border border-slate-300 px-2 py-1 text-sm"
      >
        <option value="">Not decided</option>
        {ATL_LEVELS.map((level, i) => (
          <option key={level} value={level}>
            {i + 1} – {level}
          </option>
        ))}
      </select>
      {!decided && suggested && (
        <button
          type="button"
          disabled={pending}
          onClick={() => set(suggested)}
          className="rounded border border-slate-300 px-2 py-1 text-xs font-medium hover:bg-slate-100 disabled:opacity-50"
        >
          Use the suggestion
        </button>
      )}
      {error && <span className="text-xs text-rose-700">{error}</span>}
    </span>
  );
}

/** Adds something the teacher saw herself, or the student's own rating, for any of the five skills. */
export function AtlAddObservation({ studentId }: { studentId: number }) {
  const [open, setOpen] = useState(false);
  const [cluster, setCluster] = useState<string>("Self-Management");
  const [level, setLevel] = useState<string>("Independent");
  const [source, setSource] = useState<"teacher" | "student">("teacher");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save() {
    startTransition(async () => {
      const res = await addAtlObservationAction(studentId, { cluster, level, note, source });
      setError(res.error);
      if (!res.error) {
        setNote("");
        setOpen(false);
      }
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mt-3 rounded border border-slate-300 px-2 py-1 text-xs font-medium hover:bg-slate-100"
      >
        + Add an observation
      </button>
    );
  }
  return (
    <div className="mt-3 space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1">
          <input type="radio" checked={source === "teacher"} onChange={() => setSource("teacher")} /> What I saw
        </label>
        <label className="flex items-center gap-1">
          <input type="radio" checked={source === "student"} onChange={() => setSource("student")} /> The student&rsquo;s own rating
        </label>
        <select value={cluster} onChange={(e) => setCluster(e.target.value)} className="rounded border border-slate-300 px-2 py-1" aria-label="Skill">
          {ATL_CLUSTERS.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <select value={level} onChange={(e) => setLevel(e.target.value)} className="rounded border border-slate-300 px-2 py-1" aria-label="Level">
          {ATL_LEVELS.map((l, i) => (
            <option key={l} value={l}>
              {i + 1} – {l}
            </option>
          ))}
        </select>
      </div>
      <textarea
        value={note}
        onChange={(e) => setNote(e.target.value)}
        rows={2}
        placeholder={source === "teacher" ? "What you saw, in a sentence (for you only)" : "What they said about it, if anything"}
        className="w-full rounded border border-slate-300 px-2 py-1 text-sm"
      />
      <div className="flex items-center gap-2">
        <button type="button" onClick={save} disabled={pending} className="rounded bg-slate-900 px-3 py-1 text-xs font-medium text-white disabled:opacity-50">
          {pending ? "Saving…" : "Add"}
        </button>
        <button type="button" onClick={() => setOpen(false)} className="text-xs text-slate-600 underline">
          Cancel
        </button>
        {error && <span className="text-xs text-rose-700">{error}</span>}
      </div>
    </div>
  );
}

export function AtlRemoveObservation({ studentId, id }: { studentId: number; id: number }) {
  const [pending, startTransition] = useTransition();
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => startTransition(async () => void (await deleteAtlObservationAction(studentId, id)))}
      className="ml-2 text-xs text-rose-700 underline disabled:opacity-50"
    >
      Remove
    </button>
  );
}
