/**
 * One queue for every AI request the app makes.
 *
 * Each part of the app used to keep its own limit (three students in a class run,
 * four questions of a Diploma paper, two IA drafts with five criteria each, eight
 * chunks of a math check), and they multiplied: thirteen requests were once in
 * flight together, and 29 of that burst never got an answer. Here they all wait
 * their turn, so the number in flight is one number, whatever started them.
 *
 * No imports, and no "server-only": the checks drive it directly.
 */

/** Requests in flight at once when nothing else is set. Gemini's free allowance is tighter. */
export const AT_ONCE_DEFAULT = { claude: 6, gemini: 3 } as const;
export const AT_ONCE_MAX = 10;
export const AT_ONCE_SETTING = "ai_at_once";

export function parseAtOnce(value: unknown): number | null {
  const n = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= AT_ONCE_MAX ? n : null;
}

type Queue = { running: number; waiting: (() => void)[] };
const store = globalThis as unknown as { __aiQueue?: Queue };
function queue(): Queue {
  if (!store.__aiQueue) store.__aiQueue = { running: 0, waiting: [] };
  return store.__aiQueue;
}

/** How many requests are in flight and how many are waiting, for the running bar. */
export function aiQueueState(): { running: number; waiting: number } {
  const q = queue();
  return { running: q.running, waiting: q.waiting.length };
}

/**
 * Runs `fn` when a place is free, first come first served. A place freed while
 * others wait is handed straight to the first of them, so a newcomer cannot slip
 * in ahead and the number in flight never passes `atOnce`.
 */
export async function withAiSlot<T>(atOnce: number, fn: () => Promise<T>): Promise<T> {
  const q = queue();
  if (q.running >= Math.max(1, atOnce)) {
    await new Promise<void>((resolve) => q.waiting.push(resolve));
  } else {
    q.running++;
  }
  try {
    return await fn();
  } finally {
    const next = q.waiting.shift();
    if (next) next();
    else q.running--;
  }
}

/**
 * Whether a failed request is worth one more try: the command ran and failed for
 * a passing reason. Not when nothing was sent (a name in the prompt, no sign-in,
 * no command), not when the allowance has run out, and not after a ten-minute
 * wait that already timed out.
 */
export function worthRetrying(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  if (/privacy guard|usage limit|quota|isn't signed in|isn't installed|wrong account|school account|timed out|Nothing was sent/i.test(message)) {
    return false;
  }
  return /command failed \(exit|empty reply|overloaded|ECONNRESET|socket hang up|ETIMEDOUT|EPIPE/i.test(message);
}
