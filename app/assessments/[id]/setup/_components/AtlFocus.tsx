"use client";

import { useState, useTransition } from "react";
import { setAtlFocusAction, suggestAtlFocusAction } from "@/lib/assessment/actions";
import { ATL_BY_CLUSTER, ATL_CLUSTERS, isAtlCluster } from "@/lib/atl/rubric";

/**
 * The ATL skill this task foregrounds. Every student's report on the task then
 * records an observation for the same skill (beside the Self-Management note every
 * report carries). It is evidence for the one Self-Direction level, not a grade.
 */
export function AtlFocus({ assessmentId, cluster, where }: { assessmentId: number; cluster: string | null; where: string }) {
  const [chosen, setChosen] = useState(cluster ?? "");
  const [place, setPlace] = useState(where);
  const [why, setWhy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [pending, startTransition] = useTransition();
  const [suggesting, setSuggesting] = useState(false);

  function suggest() {
    setSuggesting(true);
    setError(null);
    setWhy(null);
    void suggestAtlFocusAction(assessmentId)
      .then((res) => {
        if (res.error) setError(res.error);
        else {
          setChosen(res.cluster ?? "");
          setPlace(res.where ?? "");
          setWhy(res.why ?? null);
          setSaved(false);
        }
      })
      .finally(() => setSuggesting(false));
  }

  function save() {
    const data = new FormData();
    data.set("atl_cluster", chosen || "none");
    data.set("atl_where", place);
    startTransition(async () => {
      await setAtlFocusAction(assessmentId, data);
      setSaved(true);
    });
  }

  const skill = isAtlCluster(chosen) ? ATL_BY_CLUSTER[chosen] : null;
  return (
    <div className="mt-3 space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={chosen}
          onChange={(e) => {
            setChosen(e.target.value);
            setSaved(false);
          }}
          className="rounded-md border border-slate-300 px-2 py-1.5"
          aria-label="Focus skill"
        >
          <option value="">No focus skill (the report picks what the paper shows)</option>
          {ATL_CLUSTERS.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={suggest}
          disabled={suggesting}
          className="rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-100 disabled:opacity-50"
        >
          {suggesting ? "Reading the task…" : "Suggest from the task"}
        </button>
      </div>
      {skill && <p className="text-slate-600">{skill.scope}</p>}
      {skill && !skill.evidencedByWrittenWork && (
        <p className="rounded border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900">
          {skill.cluster} cannot be seen on a marked paper, so the reports will not judge it. Choosing it records that this
          task foregrounds it; add what you see on each student&rsquo;s page.
        </p>
      )}
      {why && <p className="text-slate-700">Why: {why}</p>}
      {chosen && (
        <label className="block">
          <span className="text-slate-700">Where in the task it shows (optional)</span>
          <input
            value={place}
            onChange={(e) => {
              setPlace(e.target.value);
              setSaved(false);
            }}
            placeholder="for example: the justification in the last two questions"
            className="mt-1 block w-full rounded-md border border-slate-300 px-2 py-1.5"
          />
        </label>
      )}
      <div className="flex items-center gap-3">
        <button type="button" onClick={save} disabled={pending} className="rounded-md bg-slate-900 px-3 py-1.5 font-medium text-white disabled:opacity-50">
          {pending ? "Saving…" : "Save"}
        </button>
        {saved && !pending && <span className="text-emerald-700">Saved ✓</span>}
        {error && <span className="text-rose-700">{error}</span>}
      </div>
    </div>
  );
}
