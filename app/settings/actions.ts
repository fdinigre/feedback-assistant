"use server";

import fs from "node:fs/promises";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { clearPreview, previewOn, setPreview } from "@/lib/db/preview";
import { getDb } from "@/lib/db";
import { listPaperJobs } from "@/lib/runs/registry";
import { activeAssessmentRuns } from "@/lib/runs/class-run";
import {
  deleteStyleExample,
  getAiRequest,
  insertStyleExample,
  listStyleExamples,
  setAppSetting,
  HIDE_NAMES_SETTING,
} from "@/lib/db/queries";
import { getForbiddenNames, scrubOutput } from "@/lib/pipeline/guards";
import { EFFORT_SETTING_KEY, parseEffort, type EffortKind } from "@/lib/ai/effort";
import { AI_PROVIDER_SETTING, aiProvider, parseAiProvider, type AiProvider } from "@/lib/ai/provider";
import {
  CLAUDE_EFFORT_KEY,
  CLAUDE_KINDS,
  CLAUDE_MODEL_KEY,
  parseClaudeEffort,
  parseClaudeModel,
  type ClaudeKind,
} from "@/lib/ai/claude-choice";
import { AT_ONCE_MAX, AT_ONCE_SETTING, parseAtOnce } from "@/lib/ai/queue";
import { claudeAccountStatus } from "@/lib/ai/claude";
import { geminiAccountStatus, type AccountStatus } from "@/lib/ai/gemini";

export type StyleExampleFormState = { error: string | null };

export async function addStyleExampleAction(
  _prevState: StyleExampleFormState,
  formData: FormData
): Promise<StyleExampleFormState> {
  const content = String(formData.get("content") ?? "").trim();
  if (!content) return { error: "Example text is required." };

  // A pasted comment usually opens with the student's name. Left in, a name on
  // the current roster would make the privacy guard refuse every report that
  // carries this example, so it is swapped for the placeholder here instead.
  const { text } = scrubOutput(content, getForbiddenNames());
  insertStyleExample({ kind: "comment", content: text });
  revalidatePath("/settings");
  return { error: null };
}

export async function deleteStyleExampleAction(
  _prevState: StyleExampleFormState,
  formData: FormData
): Promise<StyleExampleFormState> {
  const id = Number(formData.get("id"));
  const existing = listStyleExamples().find((e) => e.id === id);
  if (!existing) return { error: "Example not found." };
  if (existing.kind !== "comment") {
    return { error: "Only comment-style examples can be deleted here." };
  }

  deleteStyleExample(id);
  revalidatePath("/settings");
  return { error: null };
}

// ---------------------------------------------------------------------------
// AI request log — prompt viewer. Reads the logged prompt file straight off
// disk so the "student names never appear in prompts" claim is inspectable,
// not just asserted.
// ---------------------------------------------------------------------------

const AI_LOG_DIR = path.join(process.cwd(), "data", "ai-log");
const MAX_PROMPT_CHARS = 200_000;

export type PromptFileResult = { content: string } | { error: string };

export async function readAiRequestPrompt(id: number): Promise<PromptFileResult> {
  const request = getAiRequest(id);
  if (!request) return { error: "AI request not found." };

  const resolved = path.resolve(request.prompt_file);
  if (resolved !== AI_LOG_DIR && !resolved.startsWith(AI_LOG_DIR + path.sep)) {
    return { error: "Prompt file is outside the expected log directory." };
  }

  try {
    const raw = await fs.readFile(resolved, "utf-8");
    const content =
      raw.length > MAX_PROMPT_CHARS
        ? `${raw.slice(0, MAX_PROMPT_CHARS)}\n…[truncated]`
        : raw;
    return { content };
  } catch {
    return { error: "Could not read the prompt file — it may have been moved or deleted." };
  }
}

/** Saves how hard Gemini thinks for one kind of work (see lib/ai/effort.ts). */
export async function saveEffortAction(kind: EffortKind, value: string): Promise<{ error: string | null }> {
  const effort = parseEffort(value);
  if (!effort || !(kind in EFFORT_SETTING_KEY)) return { error: "That isn't an effort level." };
  setAppSetting(EFFORT_SETTING_KEY[kind], effort);
  revalidatePath("/settings");
  return { error: null };
}

/** Saves which Claude model, or how much effort, one kind of work gets (see lib/ai/claude-choice.ts). */
export async function saveClaudeChoiceAction(
  kind: ClaudeKind,
  what: "model" | "effort",
  value: string
): Promise<{ error: string | null }> {
  if (!(CLAUDE_KINDS as readonly string[]).includes(kind)) return { error: "That isn't a kind of work." };
  if (what === "model") {
    const model = parseClaudeModel(value);
    if (!model) return { error: "That isn't one of the models." };
    setAppSetting(CLAUDE_MODEL_KEY(kind), model);
  } else {
    const effort = parseClaudeEffort(value);
    if (!effort) return { error: "That isn't an effort level." };
    setAppSetting(CLAUDE_EFFORT_KEY(kind), effort);
  }
  revalidatePath("/settings");
  return { error: null };
}

/** Saves how many AI requests may be in flight at once (see lib/ai/queue.ts). Applies from the next request. */
export async function saveAtOnceAction(value: number): Promise<{ error: string | null }> {
  const n = parseAtOnce(value);
  if (!n) return { error: `Choose a number from 1 to ${AT_ONCE_MAX}.` };
  setAppSetting(AT_ONCE_SETTING, String(n));
  revalidatePath("/settings");
  return { error: null };
}

// ---------------------------------------------------------------------------
// Which AI marks — the switch in Settings → AI
// ---------------------------------------------------------------------------

/** Takes effect on the next AI request; nothing has to restart. */
export async function saveAiProviderAction(value: string): Promise<{ error: string | null }> {
  const provider = parseAiProvider(value);
  if (!provider) return { error: "That isn't one of the AIs the app can use." };
  setAppSetting(AI_PROVIDER_SETTING, provider);
  revalidatePath("/settings");
  return { error: null };
}

/**
 * Who each AI is signed in as. Asked for after the page has loaded: Gemini's
 * answer means signing in, which takes a few seconds, and neither sends a prompt.
 */
export async function aiAccountsAction(): Promise<{ gemini: AccountStatus; claude: AccountStatus }> {
  const [gemini, claude] = await Promise.all([geminiAccountStatus(), claudeAccountStatus()]);
  return { gemini, claude };
}

/**
 * The sign-in of the AI this copy is set to mark with, and only that one — the
 * home page asks so a broken sign-in is seen before a class is run, not half-way
 * through it. Sends no prompt.
 */
export async function currentAiStatusAction(): Promise<{ provider: AiProvider; status: AccountStatus }> {
  const provider = aiProvider();
  const status = provider === "gemini" ? await geminiAccountStatus() : await claudeAccountStatus();
  return { provider, status };
}


// Names hidden on screen
// ---------------------------------------------------------------------------

/** Shows student codes in place of names on screen (or names again). Exports and the AI name checks are not affected. */
export async function setHideNamesAction(hide: boolean): Promise<void> {
  setAppSetting(HIDE_NAMES_SETTING, hide ? "on" : "off");
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------------------
// Preview as a new teacher — an empty second database, the real one untouched.
// ---------------------------------------------------------------------------

export type PreviewState = { error: string | null; done?: string };

function busy(): boolean {
  return listPaperJobs().length > 0 || activeAssessmentRuns().length > 0;
}

/** Switches the preview on or off. Not while marking or a report is running: it would carry on in the other database. */
export async function setPreviewAction(on: boolean, _prev: PreviewState): Promise<PreviewState> {
  if (previewOn() === on) return { error: null };
  if (busy()) return { error: "Something is still running (see the bar at the top). Switch once it has finished." };
  setPreview(on);
  getDb(); // closes the one database and opens the other
  revalidatePath("/", "layout");
  redirect(on ? "/" : "/settings#preview");
}

/** Throws away everything made in the preview, so the next one starts empty again. */
export async function clearPreviewAction(_prev: PreviewState): Promise<PreviewState> {
  if (previewOn()) return { error: "Go back to your own data first." };
  getDb(); // make sure the preview database is closed
  const removed = clearPreview();
  revalidatePath("/settings");
  return { error: null, done: removed > 0 ? "Preview emptied. The next one starts from nothing." : "The preview was already empty." };
}
