import "server-only";

import { runAi } from "@/lib/ai/provider";
import { getStudent } from "@/lib/db/queries";
import { getSemesterReport, saveSemesterReport } from "@/lib/db/semester-reports";
import { getForbiddenNames, nameRegex, scrubOutput } from "@/lib/pipeline/guards";
import { firstNameOf, injectName } from "@/lib/render/names";
import { commentEvidence, type Chosen } from "@/lib/report-comments/evidence";
import { buildCommentPrompt, cleanDraft } from "@/lib/report-comments/prompt";
import { COMMENT_MAX, COMMENT_MIN, commentLength } from "@/lib/report-comments/rules";

/**
 * Drafts one semester report comment. The AI sees the student only as {{NAME}};
 * the given name goes in here, on her computer, after the draft comes back.
 *
 * A draft outside the school's 300-700 characters (counted with the name in)
 * is sent back once to be rewritten.
 */

export type Draft = {
  /** As stored: {{NAME}} where the name goes. */
  text: string;
  warnings: string[];
};

/** A friendly stop before the guard's own: which name, and where to take it out. */
function nameInPrompt(prompt: string, forbidden: string[]): string | null {
  for (const name of forbidden) {
    if (name.trim() && nameRegex(name.trim(), "i").test(prompt)) return name.trim();
  }
  return null;
}

export async function draftComment(studentId: number, semester: string, chosen: Chosen): Promise<Draft> {
  const student = getStudent(studentId);
  if (!student) throw new Error("Student not found.");
  const forbiddenNames = getForbiddenNames(student.class_id);
  const evidence = commentEvidence(studentId, semester, chosen);

  const ask = async (prompt: string): Promise<{ text: string; warnings: string[] }> => {
    const hit = nameInPrompt(prompt, forbiddenNames);
    if (hit) {
      throw new Error(
        `Nothing was sent: the facts for this comment contain the name “${hit}” (another student’s, or a word that matches one). Take it out of your note, or out of the feedback it came from, and try again.`
      );
    }
    const raw = await runAi({ purpose: "report-comment", prompt, forbiddenNames });
    const scrubbed = scrubOutput(raw, forbiddenNames);
    return { text: cleanDraft(scrubbed.text), warnings: scrubbed.warnings };
  };

  const lengthWithName = (text: string) => commentLength(injectName(text, firstNameOf(student.name)));

  let draft = await ask(buildCommentPrompt(evidence));
  const length = lengthWithName(draft.text);
  if (length < COMMENT_MIN || length > COMMENT_MAX) {
    try {
      const second = await ask(buildCommentPrompt(evidence, { previous: draft.text, length }));
      const secondLength = lengthWithName(second.text);
      if (Math.abs(secondLength - 500) < Math.abs(length - 500)) {
        draft = { text: second.text, warnings: [...draft.warnings, ...second.warnings] };
      }
    } catch {
      // Keep the first draft; the count on the page shows it is out of range.
    }
  }
  return draft;
}

/**
 * Drafts from what is saved for the student (levels, Self Direction, note) and
 * saves the draft as the comment. The whole-class page saves every row first,
 * then calls this once per student.
 */
export async function draftFromSaved(studentId: number, semester: string): Promise<Draft> {
  const saved = getSemesterReport(studentId, semester);
  const draft = await draftComment(studentId, semester, {
    levels: saved?.levels ?? {},
    grade: saved?.grade ?? null,
    selfDirection: saved?.selfDirection ?? null,
    note: saved?.note ?? "",
  });
  saveSemesterReport(studentId, semester, { comment: draft.text });
  return draft;
}
