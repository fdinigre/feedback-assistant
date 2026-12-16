import "server-only";

import { runAi } from "@/lib/ai/provider";
import { getForbiddenNames, scrubOutput } from "@/lib/pipeline/guards";
import { listCommentModels, saveCommentLessons } from "@/lib/report-comments/style";

/**
 * One pass over her before-and-after pairs: what she changes when she rewrites a
 * draft, as a short list she can read and edit in Settings. The list then goes
 * into every draft. Only {{NAME}} ever stands for a student.
 */

export function lessonsPrompt(pairs: { before: string; after: string }[]): string {
  return `A secondary school teacher rewrites AI-drafted end-of-semester report comments before they go to families. Below are drafts and her rewritten versions. Each student is written as {{NAME}}; do not guess names.

Work out what she consistently changes: tone, length, structure, how she opens and closes, what she adds, what she removes, how specific she is, how she phrases next steps, words she avoids or prefers. Ignore differences that come only from facts about one student.

Write 5 to 10 short instructions, one per line starting with "- ", addressed to the AI that writes the drafts, so its next drafts need fewer of her changes. Be concrete (quote a phrase of hers where it shows the point), and only state what the pairs show more than once.

PAIRS:
${pairs.map((p, i) => `${i + 1}. DRAFT: ${p.before}\n   HER VERSION: ${p.after}`).join("\n\n")}

Reply with the list only.`;
}

export async function learnFromRewrites(): Promise<{ lessons: string; pairs: number }> {
  const pairs = listCommentModels()
    .filter((m) => m.before?.trim())
    .slice(0, 15)
    .map((m) => ({ before: m.before!.trim(), after: m.text.trim() }));
  if (pairs.length < 2) {
    throw new Error("At least two of your rewrites need the draft they replaced. Bring in your comments over drafts the app wrote first.");
  }
  const forbiddenNames = getForbiddenNames();
  const raw = await runAi({ purpose: "report-comment-lessons", prompt: lessonsPrompt(pairs), forbiddenNames });
  const lessons = scrubOutput(raw, forbiddenNames)
    .text.split("\n")
    .map((l) => l.trim())
    .filter((l) => l.startsWith("- ") || l.startsWith("• "))
    .map((l) => `- ${l.slice(2).trim()}`)
    .join("\n");
  if (!lessons) throw new Error("The answer had no list in it. Try again.");
  saveCommentLessons(lessons);
  return { lessons, pairs: pairs.length };
}
