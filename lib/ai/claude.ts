import "server-only";

import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getAppSetting, insertAiRequest, updateAiRequestResponse } from "@/lib/db/queries";
import {
  CLAUDE_EFFORT_KEY,
  CLAUDE_MODEL_DEFAULT,
  CLAUDE_MODEL_KEY,
  claudeKindOf,
  parseClaudeEffort,
  parseClaudeModel,
} from "@/lib/ai/claude-choice";
import { nameRegex } from "@/lib/pipeline/guards";
import type { AccountStatus } from "@/lib/ai/gemini";

/**
 * Locates the `claude` CLI so the app is portable across machines (e.g. a home
 * Mac and a work computer where Homebrew may live elsewhere or not at all).
 * Order: explicit MFA_CLAUDE_BIN override → common install locations → bare
 * "claude" resolved via PATH. The override is deliberately NOT prefixed with
 * CLAUDE_ because the child-env scrub below strips any CLAUDE- or ANTHROPIC-
 * prefixed vars.
 */
function resolveClaudeBin(): string {
  const override = process.env.MFA_CLAUDE_BIN;
  if (override) return override;
  const home = process.env.HOME ?? "";
  const candidates = [
    "/opt/homebrew/bin/claude", // Apple-silicon Homebrew
    "/usr/local/bin/claude", // Intel Homebrew / manual install
    home ? `${home}/.claude/local/claude` : "",
    home ? `${home}/.local/bin/claude` : "",
  ];
  for (const candidate of candidates) {
    if (candidate && fs.existsSync(candidate)) return candidate;
  }
  return "claude"; // fall back to PATH lookup
}

const CLAUDE_BIN = resolveClaudeBin();
// The automated checks point this at a throwaway folder (tests/setup.ts).
const AI_LOG_DIR = process.env.MFA_AI_LOG_DIR || path.join(process.cwd(), "data", "ai-log");
const TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes

/** Case-insensitive, Unicode-letter-bounded search for any forbidden name. Returns the match, or null. */
function findForbiddenName(text: string, forbiddenNames: string[]): string | null {
  for (const rawName of forbiddenNames) {
    const name = rawName.trim();
    if (!name) continue;
    if (nameRegex(name, "i").test(text)) return name;
  }
  return null;
}

/**
 * The environment to run the CLI in. Inherited Claude/Anthropic session vars are
 * scrubbed: when this app is launched from inside a Claude Code session, those
 * vars point the CLI at the parent session's proxy/auth and break authentication
 * (401). A clean child env makes the CLI use the user's own login (keychain),
 * same as running `claude` in their terminal.
 */
function cleanClaudeEnv(): NodeJS.ProcessEnv {
  const childEnv: NodeJS.ProcessEnv = { NODE_ENV: process.env.NODE_ENV };
  for (const [key, value] of Object.entries(process.env)) {
    if (/^(ANTHROPIC_|CLAUDE)/i.test(key)) continue;
    if (key === "BAGGAGE" || key === "AI_AGENT") continue;
    if (/^USE_(LOCAL|STAGING)_OAUTH$/.test(key)) continue;
    childEnv[key] = value;
  }
  return childEnv;
}

/**
 * Which Claude account the CLI is signed in to, for the Settings page, from
 * `claude auth status` — local, no request sent.
 */
export function claudeAccountStatus(): Promise<AccountStatus> {
  return new Promise((resolve) => {
    let out = "";
    // A missing command arrives as the "error" event below, not as a throw.
    const child = spawn(CLAUDE_BIN, ["auth", "status"], { cwd: process.cwd(), env: cleanClaudeEnv() });
    const timer = setTimeout(() => child.kill("SIGKILL"), 30_000);
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString("utf-8")));
    child.on("error", (err) => {
      clearTimeout(timer);
      const missing = (err as NodeJS.ErrnoException).code === "ENOENT";
      resolve({ state: missing ? "not-installed" : "error", email: null, message: err.message });
    });
    child.on("close", () => {
      clearTimeout(timer);
      try {
        const status = JSON.parse(out) as { loggedIn?: boolean; email?: string; subscriptionType?: string };
        resolve(
          status.loggedIn
            ? { state: "ok", email: status.email ?? null, plan: status.subscriptionType ?? null }
            : { state: "not-signed-in", email: null }
        );
      } catch {
        resolve({ state: "error", email: null, message: "Couldn't read the sign-in status." });
      }
    });
  });
}

export type RunClaudeOptions = {
  purpose: string;
  prompt: string;
  imagePaths?: string[];
  forbiddenNames: string[];
  /**
   * A CLI model alias ("haiku", "sonnet", "opus") for work that does not need
   * the default. Transcribing and grading a paper do; sorting an existing
   * sentence into one of a dozen labelled boxes does not, and there are
   * hundreds of those to do.
   */
  model?: string;
};

/**
 * The agent's whole world for one call: a new, empty folder holding copies of the
 * page images it is meant to read and nothing else, under neutral names.
 *
 * The CLI may read any file in the folder it runs in. It used to run in the app's
 * own folder, where the unmasked page 1, the original PDFs and the database sit
 * beside the masked page it was told to read — kept from them by instruction
 * only. Run here, they are simply not there. (The Gemini adapter always did this.)
 */
export function prepareClaudeWorkspace(imagePaths: string[]): { workspace: string; pages: string[] } {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), "feedback-assistant-ai-"));
  const pages = imagePaths.map((src, i) => {
    const dest = path.join(workspace, `page-${i + 1}${path.extname(src).toLowerCase()}`);
    fs.copyFileSync(src, dest);
    return dest;
  });
  return { workspace, pages };
}

/**
 * The CLI arguments for one call. Reading is allowed only when there are pages to
 * read, and no folder is added.
 *
 * `light` (the default) starts the command without the things a marking request
 * never uses: the user's own connectors, skills and commands are not loaded, the
 * conversation is not saved, and the only tool that exists is Read (none at all
 * when there are no pages). The command then starts faster and each request
 * carries less. `light: false` is the plain form used before, kept for a `claude`
 * too old to know those options (see runClaude).
 */
export function claudeArgs(
  model: string | undefined,
  hasImages: boolean,
  opts: { effort?: string; light?: boolean } = {}
): string[] {
  const light = opts.light ?? true;
  const args = ["-p", "--output-format", "text"];
  if (light) {
    args.push("--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence");
    args.push("--tools", hasImages ? "Read" : "");
  }
  if (model) args.push("--model", model);
  if (light && opts.effort) args.push("--effort", opts.effort);
  if (hasImages) args.push("--allowedTools", "Read");
  return args;
}

/** The command did not know one of the options it was started with. */
class UnknownOptionError extends Error {}
/** The command ran and ended in failure for a reason that is neither sign-in nor a usage limit. */
class CliFailedError extends Error {}

/**
 * Whether the lighter options work with the `claude` on this Mac. `plain` is set
 * once they have been refused, and the plain form is used from then on; `lightOk`
 * once a request made with them has come back, after which a failure is just a
 * failure and not a reason to doubt the options.
 */
const cliState = globalThis as unknown as { __claudeCli?: { plain?: boolean; lightOk?: boolean } };
function cli(): { plain?: boolean; lightOk?: boolean } {
  if (!cliState.__claudeCli) cliState.__claudeCli = {};
  return cliState.__claudeCli;
}

/** The model and effort chosen in Settings for this kind of request; undefined leaves it to the command. */
export function claudeChoiceFor(purpose: string): { model?: string; effort?: string } {
  const kind = claudeKindOf(purpose);
  const model = parseClaudeModel(getAppSetting(CLAUDE_MODEL_KEY(kind))) ?? CLAUDE_MODEL_DEFAULT[kind];
  const effort = parseClaudeEffort(getAppSetting(CLAUDE_EFFORT_KEY(kind)));
  return {
    ...(model && model !== "default" ? { model } : {}),
    ...(effort && effort !== "default" ? { effort } : {}),
  };
}

/**
 * Runs a prompt through the user's Claude subscription via the headless `claude` CLI.
 * No Anthropic API key and no @anthropic-ai/sdk are used — this shells out to the
 * locally installed CLI, which authenticates via the user's existing subscription.
 */
export async function runClaude(opts: RunClaudeOptions): Promise<string> {
  const { purpose, prompt, imagePaths = [], forbiddenNames } = opts;

  // 1. PRIVACY GUARD — must run before anything is written to disk or spawned.
  const hitInPrompt = findForbiddenName(prompt, forbiddenNames);
  if (hitInPrompt) {
    throw new Error(
      `runClaude privacy guard: prompt contains forbidden name "${hitInPrompt}". Nothing was sent or logged.`
    );
  }
  const hitInPaths = findForbiddenName(imagePaths.join("\n"), forbiddenNames);
  if (hitInPaths) {
    throw new Error(
      `runClaude privacy guard: an image path contains forbidden name "${hitInPaths}". Nothing was sent or logged.`
    );
  }

  if (!fs.existsSync(AI_LOG_DIR)) {
    fs.mkdirSync(AI_LOG_DIR, { recursive: true });
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const baseName = `${timestamp}-${purpose}`;
  const promptFile = path.join(AI_LOG_DIR, `${baseName}-prompt.txt`);
  const responseFile = path.join(AI_LOG_DIR, `${baseName}-response.txt`);

  // Images aren't uploaded directly — the CLI is told to Read them from disk itself.
  // It reads copies in a folder of its own (see prepareClaudeWorkspace), so the
  // paths woven into the prompt name that folder, not the app's data.
  const { workspace, pages } = prepareClaudeWorkspace(imagePaths);
  try {
  const fullPrompt =
    pages.length > 0
      ? `${prompt}\n\n${pages.map((p) => `Read the image file at ${p}`).join("\n")}`
      : prompt;

  // 2. Log the full prompt + record the ai_requests row BEFORE spawning anything.
  fs.writeFileSync(promptFile, fullPrompt, "utf-8");
  const aiRequest = insertAiRequest({ purpose, prompt_file: promptFile });

  // 3. Spawn the headless CLI with the prompt on stdin. A step that names its own
  // model keeps it; otherwise the model and effort are the ones chosen in Settings.
  const choice = claudeChoiceFor(purpose);
  const model = opts.model ?? choice.model;

  const childEnv = cleanClaudeEnv();

  const runCli = (args: string[]) => new Promise<string>((resolve, reject) => {
    const child = spawn(CLAUDE_BIN, args, {
      // Every call, with or without pages: the CLI can read the folder it runs in.
      cwd: workspace,
      env: childEnv,
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill("SIGKILL");
      reject(new Error(`runClaude: "${purpose}" timed out after ${TIMEOUT_MS}ms`));
    }, TIMEOUT_MS);

    child.stdout.on("data", (chunk: Buffer) => {
      stdout += chunk.toString("utf-8");
    });
    child.stderr.on("data", (chunk: Buffer) => {
      stderr += chunk.toString("utf-8");
    });

    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      // ENOENT = the CLI isn't installed on this machine. The rest of the app works
      // without it; only the AI steps need it — say so plainly.
      const notInstalled = (err as NodeJS.ErrnoException).code === "ENOENT";
      reject(
        new Error(
          notInstalled
            ? "AI is unavailable: the 'claude' command isn't installed on this computer. " +
              "Install it by running  curl -fsSL https://claude.ai/install.sh | bash  in Terminal, then sign in with  ~/.local/bin/claude auth login  (it needs a Claude Pro or Max account), or switch to Gemini in Settings → AI. Everything else works without it."
            : `AI is unavailable: could not start the 'claude' command (${err.message}).`
        )
      );
    });

    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      if (code !== 0) {
        // Some CLI errors (e.g. auth failures) are printed on stdout rather than stderr,
        // so surface whichever stream has content.
        const detail = stderr.trim() || stdout.trim() || "(no output)";
        if (/unknown option|unknown argument|unrecognized option|unexpected argument|error: option|invalid (value|option|argument)|option .* requires|requires --/i.test(detail)) {
          reject(new UnknownOptionError(detail));
          return;
        }
        // Auth/login problems are the common case on a fresh machine — give a clear fix.
        const isAuth = /login|log ?in|auth|oauth|unauthor|credential|session|sign ?in/i.test(detail);
        // A usage limit is not a sign-in problem, and "session limit" used to be
        // reported as one — sending the teacher to sign in again for nothing.
        const isLimit = /usage limit|session limit|rate limit|limit reached|hit your limit|quota|resets? (at|in)\b/i.test(detail);
        const said = detail.replace(/\s+/g, " ").slice(0, 300);
        if (!isLimit && !isAuth) {
          reject(new CliFailedError(`AI is unavailable: the 'claude' command failed (exit ${code}). Details: ${detail}`));
          return;
        }
        reject(
          new Error(
            isLimit
              ? "Claude's usage limit has been reached on this account, so nothing was read or marked. " +
                `Try again once it resets, or switch to Gemini in Settings → AI. Claude said: ${said}`
              : "AI is unavailable: the 'claude' command isn't signed in on this computer. " +
                  "In Terminal, run  ~/.local/bin/claude auth login  and sign in once — then try again, " +
                  `or switch to Gemini in Settings → AI. Everything else works without it. Claude said: ${said}`
          )
        );
        return;
      }
      resolve(stdout);
    });

    child.stdin.write(fullPrompt);
    child.stdin.end();
  });

  let response: string;
  const state = cli();
  if (state.plain) {
    response = await runCli(claudeArgs(model, pages.length > 0, { light: false }));
  } else {
    try {
      response = await runCli(claudeArgs(model, pages.length > 0, { effort: choice.effort }));
      state.lightOk = true;
    } catch (err) {
      // A `claude` that does not accept the lighter options fails at once, before
      // anything is sent. So when the command says an option is unknown — or fails
      // for no stated reason before the options have ever worked on this Mac — the
      // request goes again in the plain form used before; if that works, the plain
      // form is used from then on. The app must never stop marking over an option.
      const doubtOptions =
        err instanceof UnknownOptionError || (err instanceof CliFailedError && !state.lightOk);
      if (!doubtOptions) throw err;
      try {
        response = await runCli(claudeArgs(model, pages.length > 0, { light: false }));
      } catch {
        throw err instanceof UnknownOptionError
          ? new Error(`AI is unavailable: the 'claude' command failed. Details: ${err.message}`)
          : err;
      }
      state.plain = true;
    }
  }

  // 4. Save the response and update the ai_requests row.
  fs.writeFileSync(responseFile, response, "utf-8");
  updateAiRequestResponse(aiRequest.id, responseFile);

  return response;
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
}
