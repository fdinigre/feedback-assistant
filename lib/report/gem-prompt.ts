// The "Ask AI for practice" prompt: what the report asks the AI to write, whether
// a class wants it, and the heading it is printed under. No server imports: the
// outputs panels and the exports use it.
//
// The prompt is something the student pastes into an AI study helper (her maths
// students have a Gemini gem) so it drills them on their own next steps, built
// from their actual mistakes, in their own voice. It is its own text, copied on
// its own: it goes somewhere other than the Toddle comment.

import { getSubject } from "@/lib/profiles/subjects";

/** The heading it sits under in the exports. Under 60 characters, ending in a colon, so the Toddle export reads it as a heading. */
export const PRACTICE_PROMPT_HEADING = "Ask AI for practice — paste this into your AI helper:";

/**
 * Whether reports for this class carry the prompt: the teacher's choice when she
 * has made one, else on for mathematics (as it always was) and off for other subjects.
 */
export function practicePromptOn(
  cls: { practice_prompt?: "on" | "off" | null; subject?: string | null } | null | undefined
): boolean {
  if (cls?.practice_prompt === "on") return true;
  if (cls?.practice_prompt === "off") return false;
  return getSubject(cls?.subject)?.mathematics ?? true;
}

/**
 * The prompt goes to Gemini from the student's own account, so it carries no name
 * at all — not even the token the app would swap a name into.
 */
export function cleanGemPrompt(text: unknown): string {
  return String(text ?? "")
    .replace(/\{\{\s*(FIRST)?NAME\s*\}\}[,:]?\s*/gi, "")
    .trim();
}

/** The writing rule both report prompts carry, for a student described as e.g. "a Grade 9 MYP maths student". */
export function gemPromptRule(studentLabel: string): string {
  return `7. Gem prompt: the student has a Gemini "gem" set up as their maths study helper. Write a prompt the student will
   copy into it, so the gem helps them act on "Your next steps" from the Toddle report. Write it in the STUDENT's own
   voice ("I", "me"), plain language, as ONE string with line breaks, roughly 130-220 words:
   - Start with who they are and what happened: "I'm ${studentLabel}. On my test on <the topic> I ..." Say concretely
     what went wrong, as patterns the gem can recreate, drawn from the grading evidence above — for example "when I
     rearranged 2y = 6x + 4 to make y the subject I divided only the first term". Real mistakes from this paper,
     never invented ones. No question numbers, no scores, marks, levels or grades.
   - Then a numbered list with ONE item per next step, in the same order. Like the next steps, these are skills for
     the student's NEXT assessments: start with questions like the ones this student got wrong, then the same skill
     in other topics, so it carries over. For each, say what to practise and the habit to build into it, in plain
     words — for example "give me equations to rearrange, and check that I do the same thing to every term on both
     sides"; "give me a point and an equation, and ask me to put the point in to check both sides match"; "before I
     start each question, ask me which formula I need and what each letter in it stands for". Where a step says which
     kind of task it is for, keep that.
   - Never invent a name for a technique or drill, and never ask the gem to make the student say or repeat a phrase.
     Explain any maths word the student may not know in a few words.
   - Then how to run the session: one question at a time; wait for my answer; check my working step by step and point
     to the first wrong step rather than giving the answer; give a hint if I'm stuck; show a full worked solution only
     after two tries; finish with a short summary of what I should still practise.
   - Never include any name — not the student's, not {{NAME}}, not the teacher's — nor the school or class.
   - Never ask the gem to do the student's homework or assessed work for them.`;
}

/** The field's line in the JSON shape both report prompts ask for. */
export const GEM_PROMPT_JSON_FIELD = `"gemPrompt": "<the prompt in the student's voice, as rule 7 describes>",`;


/**
 * The writing rule for the prompt. Mathematics keeps the gem rule above word for
 * word; another subject gets the same shape, about an AI study helper and its own work.
 */
export function practicePromptRule(studentLabel: string, mathematics: boolean): string {
  if (mathematics) return gemPromptRule(studentLabel);
  return `7. Practice prompt: the student uses an AI study helper (such as the one their school approves). Write a prompt the
   student will copy into it, so the helper helps them act on "Your next steps" from the Toddle report. Write it in the
   STUDENT's own voice ("I", "me"), plain language, as ONE string with line breaks, roughly 130-220 words:
   - Start with who they are and what happened: "I'm ${studentLabel}. On my task on <the topic> I ..." Say concretely
     what went wrong, as patterns the helper can recreate, drawn from the grading evidence above. Real mistakes from
     this work, never invented ones. No question numbers, no scores, marks, levels or grades.
   - Then a numbered list with ONE item per next step, in the same order. Like the next steps, these are skills for
     the student's NEXT assessments: start with practice like the parts of this task that went wrong, then the same
     skill in other contexts, so it carries over. For each, say what to practise and the habit to build into it, in
     plain words. Where a step says which kind of task it is for, keep that.
   - Never invent a name for a technique or drill, and never ask the helper to make the student say or repeat a
     phrase. Explain any subject word the student may not know in a few words.
   - Then how to run the session: one task at a time; wait for my answer; point to the first thing that needs fixing
     rather than giving the answer; give a hint if I'm stuck; show a full model answer only after two tries; finish
     with a short summary of what I should still practise.
   - Never include any name — not the student's, not {{NAME}}, not the teacher's — nor the school or class.
   - Never ask the helper to do the student's homework or assessed work for them.`;
}
