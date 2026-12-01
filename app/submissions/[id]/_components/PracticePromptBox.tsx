"use client";

import { useState } from "react";

/**
 * The "Ask AI for practice" prompt in a box of its own, with its own Copy: it
 * goes to the student's AI study helper, not into the Toddle comment. It never
 * holds a name.
 */
export function PracticePromptBox({ prompt }: { prompt: string }) {
  const [copied, setCopied] = useState(false);
  if (!prompt.trim()) return null;

  async function copy() {
    try {
      await navigator.clipboard.writeText(prompt.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API unavailable — the teacher can still select the text manually.
    }
  }

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold tracking-tight">Ask AI for practice</h2>
        <button
          type="button"
          onClick={copy}
          className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium hover:bg-slate-100"
        >
          {copied ? "Copied!" : "Copy"}
        </button>
      </div>
      <p className="mt-1 text-xs text-slate-500">
        For the student to paste into their AI study helper: practice on their own next steps, in their own voice.
        Copied on its own, separately from the Toddle comment.
      </p>
      <p className="mt-3 whitespace-pre-wrap rounded bg-slate-50 p-3 text-sm text-slate-800">{prompt.trim()}</p>
    </div>
  );
}
