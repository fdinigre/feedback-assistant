// What became of the draft feedback in the final. Marking a final starts from the
// draft: each thing the feedback asked for is looked for in the final, and for each
// criterion the app says whether the level given on the draft looks the same, higher
// or lower. It is a tool for the teacher's decision, shown to her only: never to the
// student, and never in what goes to the moderator.

import type { IaDraftFeedback, IaFollowUp, IaFollowUpPoint } from "@/lib/types";

const MAX_POINTS_PER_CRITERION = 8;

export type DraftPoint = { id: string; criterion: string; point: string };

/** The points the draft feedback raised, each with an id the answer refers to. */
export function draftPoints(fb: IaDraftFeedback, clean: (text: string) => string): DraftPoint[] {
  const out: DraftPoint[] = [];
  for (const c of fb.criteria ?? []) {
    const raised: string[] = [];
    for (const g of c.gaps ?? []) raised.push(g);
    for (const s of c.suggestions ?? []) raised.push(s);
    for (const e of c.evidence ?? []) {
      if (e.removed || e.kind !== "issue" || !e.why?.trim()) continue;
      raised.push(`${e.why.trim()} (at ${e.location || "an unnamed place"}: "${e.quote}")`);
    }
    for (const h of c.ownHighlights ?? []) {
      if (h.kind === "issue" && h.comment.trim()) raised.push(`Teacher's own comment: ${h.comment.trim()}`);
    }
    if (c.teacherComment?.trim()) raised.push(`Teacher's comment on the criterion: ${c.teacherComment.trim()}`);
    const seen = new Set<string>();
    let n = 0;
    for (const text of raised) {
      const point = clean(text).trim();
      const key = point.toLowerCase();
      if (!point || seen.has(key)) continue;
      seen.add(key);
      n++;
      if (n > MAX_POINTS_PER_CRITERION) break;
      out.push({ id: `${c.criterion}${n}`, criterion: c.criterion, point });
    }
  }
  let m = 0;
  for (const f of fb.mathCheck?.findings ?? []) {
    if (f.dismissed) continue;
    m++;
    if (m > MAX_POINTS_PER_CRITERION) break;
    out.push({ id: `M${m}`, criterion: "M", point: clean(`${f.teacherNote} (at ${f.location}: "${f.quote}")`) });
  }
  return out;
}

export function buildFollowUpPrompt(args: {
  pseudonym: string;
  subjectLine: string;
  points: DraftPoint[];
  draftLevels: { criterion: string; name: string; level: number; max: number }[];
  finalText: string;
}): string {
  const { pseudonym, subjectLine, points, draftLevels, finalText } = args;
  return `You are helping a teacher mark the FINAL version of ${subjectLine}. Author pseudonym: ${pseudonym}.
Refer to the author ONLY as {{NAME}} — never write any other name.

The teacher gave feedback on the DRAFT. Your job here is NOT to mark. It is to check, point by point,
what the author did about that feedback in the final, so the teacher can decide whether each level
given on the draft still stands. Your answer is read by the teacher only.

LEVELS GIVEN ON THE DRAFT:
${draftLevels.map((l) => `- ${l.criterion} (${l.name}): ${l.level} of ${l.max}`).join("\n")}

POINTS RAISED ON THE DRAFT (id, then the point):
${points.map((p) => `[${p.id}] ${p.point}`).join("\n")}

FINAL TEXT (pseudonymized):
${finalText}

FOR EACH POINT, by its id:
- "status": "fixed" (the final deals with it fully), "partly" (something was done, but not all of it),
  "not_fixed" (the final is as the draft was on this point), or "unclear" (the final does not let you tell).
- "where": the page or section of the final where the change is, or where it should have been.
- "note": ONE sentence, at most 30 words, saying what changed or what is still missing. Quote a few words of
  the final when that makes it checkable. Judge only from the final text: never assume a fix that is not there.

FOR EACH CRITERION listed above:
- "verdict": "higher" if the changes are enough that the draft level no longer describes the work, "lower" if
  the final is weaker on this criterion than the draft was, otherwise "same".
- "why": one or two sentences for the teacher, naming the points that decide it. This is advice on whether to
  look again, not a mark: give no number.

Return ONLY strict JSON, one object exactly:
{ "points": [ { "id": "<id>", "status": "fixed" | "partly" | "not_fixed" | "unclear", "where": "<string>", "note": "<string>" } ],
  "criteria": [ { "criterion": "<key>", "verdict": "same" | "higher" | "lower", "why": "<string>" } ] }
No prose, no code fences.`;
}

const STATUSES = ["fixed", "partly", "not_fixed", "unclear"] as const;
const VERDICTS = ["same", "higher", "lower"] as const;

/** The AI's answer made safe to store, joined back to the points and levels it was asked about. */
export function readFollowUp(
  raw: { points?: unknown; criteria?: unknown } | null | undefined,
  points: DraftPoint[],
  draftLevels: { criterion: string; level: number }[],
  clean: (text: string) => string,
  madeAt: string
): IaFollowUp {
  const answered = new Map<string, Record<string, unknown>>();
  if (raw && Array.isArray(raw.points)) {
    for (const item of raw.points) {
      if (item && typeof item === "object") {
        const r = item as Record<string, unknown>;
        answered.set(String(r.id ?? "").trim().replace(/^\[|\]$/g, ""), r);
      }
    }
  }
  const outPoints: IaFollowUpPoint[] = points.map((p) => {
    const r = answered.get(p.id);
    const status = STATUSES.find((s) => s === r?.status) ?? "unclear";
    const where = clean(String(r?.where ?? "").trim());
    return {
      criterion: p.criterion,
      point: p.point,
      status,
      ...(where ? { where } : {}),
      note: clean(String(r?.note ?? "").trim()) || "The follow-up gave no answer for this point.",
    };
  });
  const verdicts = new Map<string, Record<string, unknown>>();
  if (raw && Array.isArray(raw.criteria)) {
    for (const item of raw.criteria) {
      if (item && typeof item === "object") {
        const r = item as Record<string, unknown>;
        verdicts.set(String(r.criterion ?? "").trim(), r);
      }
    }
  }
  return {
    points: outPoints,
    criteria: draftLevels.map((l) => {
      const r = verdicts.get(l.criterion);
      return {
        criterion: l.criterion,
        draftLevel: l.level,
        verdict: VERDICTS.find((v) => v === r?.verdict) ?? "same",
        why: clean(String(r?.why ?? "").trim()),
      };
    }),
    madeAt,
  };
}

/** The follow-up as the marking prompt sees it. */
export function followUpPromptBlock(followUp: IaFollowUp | undefined): string {
  if (!followUp) return "";
  const word = { fixed: "fixed", partly: "partly fixed", not_fixed: "not fixed", unclear: "unclear" } as const;
  return `
WHAT BECAME OF THE DRAFT FEEDBACK (checked separately, point by point, against this final):
${followUp.criteria
  .map((c) => `- ${c.criterion}: level on the draft ${c.draftLevel}; the follow-up suggests "${c.verdict}"${c.why ? ` — ${c.why}` : ""}`)
  .join("\n")}
${followUp.points.map((p) => `  · [${p.criterion}] ${word[p.status]}: ${p.point}${p.note ? ` → ${p.note}` : ""}`).join("\n")}
Use this to decide whether each draft level stands or has changed. It is a guide to where to look, not a
mark: every mark must still be justified from the final text itself.
`;
}
