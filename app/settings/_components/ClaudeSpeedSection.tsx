"use client";

import { useState, useTransition } from "react";
import { saveAtOnceAction, saveClaudeChoiceAction } from "../actions";
import {
  CLAUDE_EFFORTS,
  CLAUDE_KINDS,
  CLAUDE_MODEL_DEFAULT,
  CLAUDE_MODELS,
  type ClaudeEffort,
  type ClaudeKind,
  type ClaudeModel,
} from "@/lib/ai/claude-choice";
import { AT_ONCE_MAX } from "@/lib/ai/queue";

const KIND_TEXT: Record<ClaudeKind, { title: string; detail: string }> = {
  reading: {
    title: "Reading student work",
    detail: "Writing out what is on the scanned pages, the closer second look, and the IA math check.",
  },
  marking: {
    title: "Marking",
    detail: "Both marking passes, criterion levels, project levels and the IA criteria.",
  },
  writing: {
    title: "Writing",
    detail: "Reports, comments for students, cover notes, annotated papers and summaries.",
  },
  setup: {
    title: "Setting up an assessment",
    detail: "Reading the blank test, proposing questions and answer keys, reading markschemes and guides.",
  },
};

const MODEL_LABEL: Record<ClaudeModel, string> = {
  default: "Whatever Claude uses by default",
  opus: "Opus — most careful, slowest",
  sonnet: "Sonnet — faster",
  haiku: "Haiku — fastest, for simple work",
};

const EFFORT_LABEL: Record<ClaudeEffort, string> = {
  default: "Default effort",
  low: "Low — fastest",
  medium: "Medium",
  high: "High — most careful",
};

export function ClaudeSpeedSection({
  models,
  efforts,
  atOnce,
  atOnceDefault,
  onClaude,
}: {
  models: Record<ClaudeKind, ClaudeModel>;
  efforts: Record<ClaudeKind, ClaudeEffort>;
  atOnce: number;
  atOnceDefault: number;
  /** The model and effort only steer Claude; a copy running on Gemini shows them for reference. */
  onClaude: boolean;
}) {
  const [model, setModel] = useState(models);
  const [effort, setEffort] = useState(efforts);
  const [count, setCount] = useState(atOnce);
  const [saved, setSaved] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function save(key: string, run: () => Promise<{ error: string | null }>) {
    setSaved(null);
    setError(null);
    startTransition(async () => {
      const res = await run();
      if (res.error) setError(res.error);
      else setSaved(key);
    });
  }

  return (
    <section className="look-panel">
      <h2 className="text-lg font-medium">Speed: which Claude model does what</h2>
      <p className="mt-1 max-w-[70ch] text-sm text-slate-600">
        Left on the default, a step runs on whatever model and effort Claude happens to use on this Mac,
        which changes over time: reading the same kind of paper has taken half a minute one week and four
        minutes another. Choosing a model and an effort here makes a step take about the same time, and
        work the same way, every week. <strong>Writing</strong> and <strong>Setting up</strong> start on
        the faster model: reports are written from marks already settled, and you check everything setup
        proposes. Before changing Reading or Marking, run one paper you have already marked and compare.
        Sorting mistakes into your list always runs on the small model.
      </p>
      {!onClaude && (
        <p className="mt-2 text-sm text-amber-800">
          Gemini is doing the marking (see AI above), so the model and effort here have no effect until you
          switch to Claude. The number of requests at once applies to both.
        </p>
      )}
      <div className="mt-3 divide-y divide-slate-200 rounded-md border border-slate-200 bg-white">
        {CLAUDE_KINDS.map((kind) => (
          <div key={kind} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-slate-900">{KIND_TEXT[kind].title}</p>
              <p className="text-xs text-slate-500">{KIND_TEXT[kind].detail}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={model[kind]}
                onChange={(e) => {
                  const value = e.target.value as ClaudeModel;
                  setModel((m) => ({ ...m, [kind]: value }));
                  save(kind, () => saveClaudeChoiceAction(kind, "model", value));
                }}
                disabled={pending}
                aria-label={`${KIND_TEXT[kind].title}: model`}
                className="rounded-md border border-slate-300 px-2 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-500"
              >
                {CLAUDE_MODELS.map((m) => (
                  <option key={m} value={m}>
                    {MODEL_LABEL[m]}
                    {m === CLAUDE_MODEL_DEFAULT[kind] ? " (recommended)" : ""}
                  </option>
                ))}
              </select>
              <select
                value={effort[kind]}
                onChange={(e) => {
                  const value = e.target.value as ClaudeEffort;
                  setEffort((v) => ({ ...v, [kind]: value }));
                  save(kind, () => saveClaudeChoiceAction(kind, "effort", value));
                }}
                disabled={pending}
                aria-label={`${KIND_TEXT[kind].title}: effort`}
                className="rounded-md border border-slate-300 px-2 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-500"
              >
                {CLAUDE_EFFORTS.map((v) => (
                  <option key={v} value={v}>
                    {EFFORT_LABEL[v]}
                  </option>
                ))}
              </select>
              <span className="w-12 text-xs text-emerald-700">{saved === kind ? "Saved ✓" : ""}</span>
            </div>
          </div>
        ))}
        <div className="flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-slate-900">Requests to the AI at once</p>
            <p className="text-xs text-slate-500">
              Across everything the app is doing. More is faster for a whole class; too many and the AI
              starts refusing requests. Lower it if a class run shows errors about limits.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={count}
              onChange={(e) => {
                const value = Number(e.target.value);
                setCount(value);
                save("atOnce", () => saveAtOnceAction(value));
              }}
              disabled={pending}
              aria-label="Requests to the AI at once"
              className="rounded-md border border-slate-300 px-2 py-1.5 text-sm disabled:bg-slate-100 disabled:text-slate-500"
            >
              {Array.from({ length: AT_ONCE_MAX }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                  {n === atOnceDefault ? " (recommended)" : ""}
                </option>
              ))}
            </select>
            <span className="w-12 text-xs text-emerald-700">{saved === "atOnce" ? "Saved ✓" : ""}</span>
          </div>
        </div>
      </div>
      {error && <p className="mt-2 text-sm text-red-600">{error}</p>}
    </section>
  );
}
