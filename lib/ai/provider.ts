import "server-only";

import { runClaude, type RunClaudeOptions } from "@/lib/ai/claude";
import { runGemini } from "@/lib/ai/gemini";
import { getAppSetting } from "@/lib/db/queries";
import { AT_ONCE_DEFAULT, AT_ONCE_SETTING, parseAtOnce, withAiSlot, worthRetrying } from "@/lib/ai/queue";

// Single place the whole app asks "run this prompt through the AI". The backend
// is the one chosen in Settings → AI, else the MFA_AI_PROVIDER env var the
// installer writes (default "claude"), so the same
// code runs on a teacher's Claude subscription OR on Gemini without touching any
// pipeline. The privacy guard, pseudonymization and page masking are identical
// either way — they run before this call, and each adapter re-checks the prompt
// before it leaves the machine.

export type AiProvider = "claude" | "gemini";
export type { RunClaudeOptions as RunAiOptions };

/** The app_settings key the Settings switch is stored under. */
export const AI_PROVIDER_SETTING = "ai_provider";

export function parseAiProvider(value: unknown): AiProvider | null {
  const v = typeof value === "string" ? value.trim().toLowerCase() : "";
  return v === "gemini" || v === "claude" ? v : null;
}

/**
 * Read on every request, so switching in Settings takes effect on the next one
 * without restarting the app. Until a choice is made there, the installer's
 * setting stands — Gemini on a colleague's copy.
 */
export function aiProvider(): AiProvider {
  const chosen = parseAiProvider(getAppSetting(AI_PROVIDER_SETTING));
  return chosen ?? (parseAiProvider(process.env.MFA_AI_PROVIDER) === "gemini" ? "gemini" : "claude");
}

/** How many requests may be in flight at once: the number set in Settings, else the backend's default. */
export function aiAtOnce(backend: AiProvider = aiProvider()): number {
  return parseAtOnce(getAppSetting(AT_ONCE_SETTING)) ?? AT_ONCE_DEFAULT[backend];
}

/** The pause before the one retry; the checks set it to nothing. */
const RETRY_AFTER_MS = Number(process.env.MFA_AI_RETRY_MS ?? 15_000);

/**
 * `provider` pins one call to one backend, whatever the app is set to. A feature
 * that may only run through a particular account needs that guaranteed in code
 * rather than left to an environment variable someone can change.
 *
 * Every request waits its turn in the one queue (lib/ai/queue.ts), and one that
 * fails for a passing reason is tried once more after a short pause, so a single
 * hiccup no longer costs a paper its place in a class run.
 */
export async function runAi(
  opts: RunClaudeOptions & { provider?: AiProvider }
): Promise<string> {
  const backend = opts.provider ?? aiProvider();
  const run = () => (backend === "gemini" ? runGemini(opts) : runClaude(opts));
  return withAiSlot(aiAtOnce(backend), async () => {
    try {
      return await run();
    } catch (err) {
      if (!worthRetrying(err)) throw err;
      if (RETRY_AFTER_MS > 0) await new Promise((resolve) => setTimeout(resolve, RETRY_AFTER_MS));
      return run();
    }
  });
}
