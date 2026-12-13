// A student's next steps as one running list across assessments, instead of a copy
// of the last report. Pure: no database and no server imports, so the report
// prompts, the student page and the tests all use it.
//
// The list is worked out from the approved reports, oldest first, every time it is
// shown. Nothing is stored except the teacher's own ticks, so regenerating or
// un-approving a report can never leave the list out of step with the reports.

export const STEP_KINDS = ["maths", "habits", "explaining"] as const;
export type StepKind = (typeof STEP_KINDS)[number];
export const STEP_KIND_LABEL: Record<StepKind, string> = {
  maths: "Maths skills",
  habits: "Test habits",
  explaining: "Explaining and justifying",
};

/** How many next steps a report may carry: a student can act on three. */
export const MAX_STEPS = 3;

export const STEP_STATUSES = ["done", "partly", "not_yet", "no_evidence"] as const;
export type StepStatus = (typeof STEP_STATUSES)[number];
export const STEP_STATUS_LABEL: Record<StepStatus, string> = {
  done: "Shown",
  partly: "Partly shown",
  not_yet: "Not shown yet",
  no_evidence: "Not tested",
};

export type StepMeta = { text: string; kind: StepKind; repeats?: string };
/** `text` is the step's own words, kept so the report editor can show what was checked. */
export type StepCheck = { key: string; status: StepStatus; note: string; text?: string };

/** What the list is built from: one approved report. */
export type StepSource = {
  submissionId: number;
  title: string;
  steps: string[];
  /** Present on reports written since the running list existed; absent on older ones. */
  meta?: StepMeta[];
  checks?: StepCheck[];
};

export type Step = {
  key: string;
  text: string;
  kind: StepKind;
  /** The task whose report first gave it. */
  from: string;
  /** Later tasks whose report gave it again. */
  again: string[];
  /** The latest paper it was checked against, and what that paper showed. */
  lastCheck?: { status: StepStatus; note: string; title: string };
  /** Closed: ticked by the teacher (with the day), or shown on a later paper. */
  done?: { by: "teacher"; at: string } | { by: "paper"; title: string };
};

function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) >>> 0;
  return h.toString(36);
}

/** Names a step by the report it came from and its words: an edited step is a new step. */
export function stepKey(submissionId: number, text: string): string {
  return `${submissionId}:${hash(text.trim().toLowerCase().replace(/\s+/g, " "))}`;
}

/** A learning-target statement ("I can …") is not something to do next. */
function isTargetStatement(text: string): boolean {
  return /^\s*i can\b/i.test(text);
}

/** A report's steps as they are kept: no "I can" statements, the first three. */
export function capSteps(steps: string[]): string[] {
  return steps.map((s) => s.trim()).filter((s) => s && !isTargetStatement(s)).slice(0, MAX_STEPS);
}

/** The kind of a step that carries none (older reports, or one the teacher wrote). */
export function classifyStep(text: string): StepKind {
  const t = text.toLowerCase();
  if (/\b(justify|justif|explain|describe|interpret|comment|conclusion|conclude|sentence|in context|reason|hypothes|say why|write the)\b/.test(t)) return "explaining";
  if (/\b(check|read the|reread|round|units?|show (every|each|all|your)|working|skipp|attempt|time|pace|label|underline|mark the|calculator|significant figures|clearly)\b/.test(t)) return "habits";
  return "maths";
}

/**
 * The running list. Reports come oldest first. A report from before the list existed
 * (no meta) behaves as it always did: its steps replace the ones older reports left
 * open. A newer report checks the open steps against its paper and adds its own; a
 * step it gives again is marked on the one already open instead of listed twice.
 * `ticks` are the teacher's own, by step key.
 */
export function buildStepList(sources: StepSource[], ticks: Map<string, string> = new Map()): { open: Step[]; done: Step[] } {
  let open: Step[] = [];
  const done: Step[] = [];
  let legacyKeys = new Set<string>();

  for (const src of sources) {
    const metaByText = new Map((src.meta ?? []).map((m) => [m.text.trim(), m]));
    const steps = capSteps(src.steps);
    if (!src.meta) {
      open = open.filter((s) => !legacyKeys.has(s.key));
      legacyKeys = new Set();
    }
    for (const check of src.checks ?? []) {
      const step = open.find((s) => s.key === check.key);
      if (!step) continue;
      step.lastCheck = { status: check.status, note: check.note, title: src.title };
      if (check.status === "done") {
        step.done = { by: "paper", title: src.title };
        open = open.filter((s) => s !== step);
        done.push(step);
      }
    }
    for (const text of steps) {
      const meta = metaByText.get(text);
      const earlier = meta?.repeats ? open.find((s) => s.key === meta.repeats) : undefined;
      if (earlier) {
        if (!earlier.again.includes(src.title)) earlier.again.push(src.title);
        continue;
      }
      const key = stepKey(src.submissionId, text);
      if (open.some((s) => s.key === key) || done.some((s) => s.key === key)) continue;
      open.push({ key, text, kind: meta?.kind ?? classifyStep(text), from: src.title, again: [] });
      if (!src.meta) legacyKeys.add(key);
    }
  }

  const stillOpen: Step[] = [];
  for (const step of open) {
    const at = ticks.get(step.key);
    if (at) done.push({ ...step, done: { by: "teacher", at } });
    else stillOpen.push(step);
  }
  return { open: stillOpen, done };
}

// --- the report prompt -------------------------------------------------------

/** The open steps as the report prompt sees them, each with a short id to answer by. */
export function openStepsPromptBlock(open: Step[]): string {
  if (open.length === 0) return "";
  return `
OPEN NEXT STEPS from this student's earlier reports (id, then the step as it was given):
${open.map((s, i) => `[S${i + 1}] ${s.text}`).join("\n")}
For EACH of them, say in "stepChecks" what THIS paper shows:
- "done": the paper gave a real chance to use it and the student did, consistently.
- "partly": used in some places and not in others.
- "not_yet": the paper gave the chance and the student did not use it.
- "no_evidence": this paper did not call for it. Use this freely: never guess.
"note" is one short sentence FOR THE TEACHER saying what you saw (it may cite a question; it is not shown to
the student). And when one of this report's own actionable steps is the SAME skill as an open step, give that
open step's id in "repeats" for it instead of treating it as new: a step given again is still one step.
`;
}

/** The fields both report prompts ask for beside "actionableSteps". */
export function stepsJsonShape(hasOpen: boolean): string {
  return `"stepMeta": [ { "step": <position of the step in actionableSteps, counting from 1>, "kind": "<maths | habits | explaining>", "repeats": ${
    hasOpen ? `"<id of the open step it repeats, e.g. S2>" or null` : "null"
  } } ],
  "stepChecks": ${hasOpen ? `[ { "id": "<S1, S2, …>", "status": "<done | partly | not_yet | no_evidence>", "note": "<one short sentence, for the teacher>" } ]` : "[]"},`;
}

/** The answer made safe to store, the short ids turned back into step keys. */
export function readStepAnswers(
  raw: { stepMeta?: unknown; stepChecks?: unknown },
  steps: string[],
  open: Step[],
  clean: (text: string) => string
): { meta: StepMeta[]; checks: StepCheck[] } {
  const keyOf = (id: unknown): string | undefined => {
    const m = /^\[?S(\d+)\]?$/i.exec(String(id ?? "").trim());
    return m ? open[Number(m[1]) - 1]?.key : undefined;
  };
  const byPosition = new Map<number, Record<string, unknown>>();
  if (Array.isArray(raw.stepMeta)) {
    for (const item of raw.stepMeta) {
      if (item && typeof item === "object") {
        const r = item as Record<string, unknown>;
        byPosition.set(Number(r.step), r);
      }
    }
  }
  const meta: StepMeta[] = steps.map((text, i) => {
    const r = byPosition.get(i + 1);
    const kind = STEP_KINDS.find((k) => k === r?.kind) ?? classifyStep(text);
    const repeats = keyOf(r?.repeats);
    return { text, kind, ...(repeats ? { repeats } : {}) };
  });
  const checks: StepCheck[] = [];
  if (Array.isArray(raw.stepChecks)) {
    for (const item of raw.stepChecks) {
      if (!item || typeof item !== "object") continue;
      const r = item as Record<string, unknown>;
      const key = keyOf(r.id);
      const status = STEP_STATUSES.find((s) => s === r.status);
      if (!key || !status || checks.some((c) => c.key === key)) continue;
      checks.push({ key, status, note: clean(String(r.note ?? "").trim()), text: open.find((s) => s.key === key)?.text });
    }
  }
  return { meta, checks };
}
