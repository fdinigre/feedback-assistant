import "server-only";

import { runAi } from "@/lib/ai/provider";
import { getStudent, listStudents } from "@/lib/db/queries";
import { getSemesterReport, listSemesterReports, saveSemesterReport } from "@/lib/db/semester-reports";
import { getForbiddenNames, nameRegex, scrubOutput } from "@/lib/pipeline/guards";
import { firstNameOf, injectName } from "@/lib/render/names";
import { commentEvidence, type Chosen } from "@/lib/report-comments/evidence";
import { buildCommentPrompt, cleanDraft, openingOf, type Variety } from "@/lib/report-comments/prompt";
import { getCommentStyle } from "@/lib/report-comments/style";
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

/**
 * Openings of the drafts written in the last hour, per class and semester,
 * newest first. Drafting the whole class runs several drafts at once and saves
 * each only when it is done, so this lets every new draft see the ones just
 * written before they reach the database.
 */
const recentOpenings = new Map<string, { studentId: number; opening: string; at: number }[]>();
const RECENT_MS = 60 * 60 * 1000;

function rememberOpening(classId: number, semester: string, studentId: number, opening: string) {
  const key = `${classId}|${semester}`;
  const now = Date.now();
  const list = (recentOpenings.get(key) ?? []).filter((r) => r.studentId !== studentId && now - r.at < RECENT_MS);
  recentOpenings.set(key, [{ studentId, opening, at: now }, ...list].slice(0, 40));
}

/**
 * Keeps a class's drafts from sounding alike: the student's place in the class
 * picks their opening angle and which models they see, and the openings of the
 * class's other comments are listed to be avoided. Those comments are stored
 * with {{NAME}}; any other name in them is taken out before they are sent.
 */
function varietyFor(studentId: number, classId: number, semester: string, forbiddenNames: string[]): Variety {
  const students = listStudents(classId);
  const seed = Math.max(0, students.findIndex((s) => s.id === studentId));
  const others = listSemesterReports(
    students.filter((s) => s.id !== studentId).map((s) => s.id),
    semester
  );
  const now = Date.now();
  const justWritten = (recentOpenings.get(`${classId}|${semester}`) ?? [])
    .filter((r) => r.studentId !== studentId && now - r.at < RECENT_MS)
    .map((r) => r.opening);
  const saved = [...others.values()]
    .map((r) => r.comment.trim())
    .filter(Boolean)
    .map((c) => openingOf(c));
  const avoidOpenings = [...justWritten, ...saved].map((o) => scrubOutput(o, forbiddenNames).text);
  return { seed, avoidOpenings: [...new Set(avoidOpenings)] };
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

  const style = getCommentStyle();
  const variety = varietyFor(student.id, student.class_id, semester, forbiddenNames);
  let draft = await ask(buildCommentPrompt(evidence, undefined, style, variety));
  const length = lengthWithName(draft.text);
  if (length < COMMENT_MIN || length > COMMENT_MAX) {
    try {
      const second = await ask(buildCommentPrompt(evidence, { previous: draft.text, length }, style, variety));
      const secondLength = lengthWithName(second.text);
      if (Math.abs(secondLength - 500) < Math.abs(length - 500)) {
        draft = { text: second.text, warnings: [...draft.warnings, ...second.warnings] };
      }
    } catch {
      // Keep the first draft; the count on the page shows it is out of range.
    }
  }
  rememberOpening(student.class_id, semester, student.id, openingOf(draft.text));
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
