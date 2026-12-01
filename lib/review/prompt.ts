import "server-only";

import { courseLabel } from "@/lib/assessment/course";
import { getClass, getStudent } from "@/lib/db/queries";
import { getTarget } from "@/lib/db/skill-targets";
import { getForbiddenNames, scrubOutput } from "@/lib/pipeline/guards";
import { computeTargetTrends, type TrendScope } from "@/lib/targets/trends";

export const MAX_REVIEW_TARGETS = 8;

/**
 * A prompt the teacher copies into Claude or Gemini to write a review task from
 * the targets she picked. Nothing identifies a student: the scope is described
 * by course, and the marking notes are scrubbed of every roster name.
 */
export function buildReviewPrompt(input: {
  targetIds: string[];
  scope: TrendScope;
  questionsPerTarget?: number;
  extra?: string;
}): { prompt: string; dropped: number } {
  const picked = input.targetIds.map((id) => getTarget(id)).filter((t): t is NonNullable<typeof t> => !!t);
  if (picked.length === 0) throw new Error("Pick at least one learning target.");
  const targets = picked.slice(0, MAX_REVIEW_TARGETS);
  const perTarget = Math.min(Math.max(input.questionsPerTarget ?? 4, 2), 6);

  const rows = new Map(computeTargetTrends(input.scope).rows.map((r) => [r.id, r]));
  const student = input.scope.studentId ? getStudent(input.scope.studentId) : undefined;
  const scopeClass = getClass(student?.class_id ?? input.scope.classId ?? -1);

  // Who it is for, by course only. Across all classes: the courses of the students affected.
  const courseOf = (classId: number | null | undefined) => {
    const cls = classId ? getClass(classId) : undefined;
    return cls ? `${courseLabel(cls)}, ${cls.programme}` : null;
  };
  let audience: string;
  if (student) {
    audience = `one student in ${courseOf(student.class_id) ?? "secondary school mathematics"}, working on their own`;
  } else if (scopeClass) {
    audience = `a ${courseOf(scopeClass.id)} mathematics class`;
  } else {
    const courses = new Set<string>();
    for (const t of targets) {
      for (const s of rows.get(t.id)?.students ?? []) {
        const c = courseOf(getStudent(s.id)?.class_id);
        if (c) courses.add(c);
      }
    }
    audience =
      courses.size === 0
        ? "secondary school mathematics students"
        : `students from these courses: ${[...courses].join("; ")} (pitch at the lowest of these)`;
  }

  const block = targets
    .map((t, i) => {
      const row = rows.get(t.id);
      const notes = [...new Set((row?.notes ?? []).map((n) => n.quote.replace(/\s+/g, " ").trim()))].slice(-5);
      const reach = row
        ? student
          ? `seen on ${row.assessmentTitles.length} of their tasks`
          : `${row.students.length} student${row.students.length === 1 ? "" : "s"}, ${row.activeNow} still on their latest paper`
        : "";
      return [
        `${i + 1}. ${t.statement}${reach ? `  (${reach})` : ""}`,
        notes.length
          ? `   What went wrong in the marking:\n${notes.map((n) => `   - "${n}"`).join("\n")}`
          : "   (no marking notes on file)",
      ].join("\n");
    })
    .join("\n\n");

  const extra = (input.extra ?? "").trim();

  const prompt = `You are an experienced secondary mathematics teacher. Write a printable review worksheet for ${audience}.

The worksheet targets the learning targets below. They are earlier-years skills that students keep losing marks on in assessments, so keep the context and difficulty right for the course, but make every question practise ONLY its own target. Use the marking notes to see exactly which slip to aim at.

LEARNING TARGETS
${block}

STRUCTURE
- A title and two sentences for students on how to use the sheet.
- One section per target, in the order above. The section heading is the "I can ..." statement, word for word.
- In each section:
  - A worked example: one question solved step by step, one step per line, with a short reason for each step. End with a "Watch out:" line naming the slip from the marking notes and how to avoid it.
  - ${perTarget} practice questions, numbered within the section (1a, 1b, ...), easiest first: routine fluency first, then a question in context, and finish with a "spot the mistake" question showing a short worked solution that contains the slip from the notes, for the student to find and correct.
  - Space for working after each question.
- An answer key at the end, on a separate page: every answer with its key working, not just the final value.

NOTATION AND FORMATTING
- Proper mathematical notation throughout, typeset with LaTeX: $...$ inline and $$...$$ for displayed working. Use \\frac for fractions, real powers and roots, \\times and \\div, \\le and \\ge, and the minus sign. Never write maths as plain text like 3/4x or x^2.
- Put negative numbers in brackets when they are substituted, e.g. $3 - (-2)$ and $(-4)^2$.
- Coordinates as $(x, y)$, units where they belong, and a stated degree of accuracy for any rounding.
- No diagrams unless a question cannot work without one; then describe it precisely so it can be drawn.
- Use neutral contexts and no names of real people.

BEFORE YOU FINISH
- Solve every question yourself and check each answer in the key. Fix any question whose answer is not exact or not unique.
- Check every question tests its own target and nothing harder than the course expects.

OUTPUT
If you can create files, give me the worksheet as a document I can print (A4, with the answer key starting on a new page). Otherwise write it in Markdown with LaTeX so I can paste it into a document.${
    extra ? `\n\nALSO FROM THE TEACHER\n${extra}` : ""
  }`;

  // Last guard: no roster name leaves in the prompt, whatever the marking notes say.
  const scrubbed = scrubOutput(prompt, getForbiddenNames()).text.replace(/\{\{NAME\}\}/g, "the student");
  return { prompt: scrubbed, dropped: picked.length - targets.length };
}
