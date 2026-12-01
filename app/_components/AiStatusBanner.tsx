"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { currentAiStatusAction } from "../settings/actions";
import { describeAiAccount } from "../settings/_components/AiProviderSection";

const CACHE_KEY = "ai-status-ok-at";
const CACHE_MS = 10 * 60 * 1000;

/**
 * Says so on the home page when the AI this copy marks with is not signed in (or
 * is signed in to the wrong account), with what to do about it. Until now that was
 * only found out when the first paper failed. Shows nothing while it checks and
 * nothing when the sign-in is fine; a good answer is remembered for ten minutes,
 * because asking Gemini who it is takes a few seconds.
 */
export function AiStatusBanner() {
  const [problem, setProblem] = useState<{ name: string; text: string } | null>(null);

  useEffect(() => {
    let live = true;
    try {
      const at = Number(window.sessionStorage.getItem(CACHE_KEY) ?? 0);
      if (at && Date.now() - at < CACHE_MS) return;
    } catch {
      // No session storage: just ask.
    }
    currentAiStatusAction()
      .then(({ provider, status }) => {
        if (!live) return;
        const name = provider === "gemini" ? "Gemini" : "Claude";
        if (status.state === "ok") {
          try {
            window.sessionStorage.setItem(CACHE_KEY, String(Date.now()));
          } catch {
            // Not remembered; it will ask again next time.
          }
          return;
        }
        setProblem({ name, text: describeAiAccount(provider, status).text });
      })
      .catch(() => {
        // The check itself failed; Settings shows the detail, and marking will say so too.
      });
    return () => {
      live = false;
    };
  }, []);

  if (!problem) return null;
  return (
    <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 px-6 py-5">
      <p className="text-[17px] font-medium leading-snug text-amber-900">
        {problem.name} is not ready, so papers cannot be read or marked yet.
      </p>
      <p className="mt-1 text-sm text-amber-900">{problem.text}</p>
      <p className="mt-3 text-sm">
        <Link href="/settings" className="font-medium text-blue-700 underline">
          Open Settings to check the AI account or switch to the other one
        </Link>
      </p>
    </div>
  );
}
