import { COMMENT_AIM, COMMENT_MAX, COMMENT_MIN, SELF_DIRECTION_SCALE } from "@/lib/report-comments/rules";

/**
 * The prompt for one semester report comment. Pure: everything in it is passed
 * in, already anonymised (the student is {{NAME}}), so the checks can read it.
 *
 * The comment is held to the school's rules: 300-700 characters, a balance of
 * ATL and subject, actionable, personal, second person, formal, no comparison
 * with other students.
 */

export type CommentEvidence = {
  subject: string;
  /** "Extended", "Standard", "AI SL"; empty when the class has none. */
  course: string;
  programme: "MYP" | "DP";
  gradeYear: number;
  semester: string;
  /** MYP: the four criteria and the level she chose for each. */
  criteria: { letter: string; name: string; level: number | null; previous: number | null; tasks: string[] }[];
  /** The 1-7 grade, and what it means on the school's descriptors. */
  grade: number | null;
  gradeDescriptor: string | null;
  /** Her Self-Direction rating for this class. */
  selfDirection: string | null;
  /** What was seen of each ATL skill this semester (teacher notes and what papers showed). */
  atl: { skill: string; level: string; note: string; where: string }[];
  /** From the approved report on each task this semester. */
  tasks: { title: string; strengths: string[]; areas: string[] }[];
  /** Rubric strands: highest band reached, and what the next band asks for. */
  strands: { criterion: string; strand: string; reached: string | null; next: string | null }[];
  /** Learning targets that keep coming up in their marking. */
  targets: string[];
  /** Kinds of mistake seen more than once, and whether they have stopped. */
  mistakes: string[];
  /** Next steps given during the semester: done, and still open. */
  stepsDone: string[];
  stepsOpen: string[];
  /** Her own words about the student (optional). */
  teacherNote: string;
};

function list(items: string[], empty = "(none on record)"): string {
  return items.length ? items.map((i) => `- ${i}`).join("\n") : empty;
}

/** The facts the AI writes from, as she can read them on the page. */
export function evidenceBlock(e: CommentEvidence): string {
  const scale = SELF_DIRECTION_SCALE.find((s) => s.level === e.selfDirection);
  const parts: string[] = [];
  parts.push(
    `COURSE: ${e.programme} ${e.subject}${e.course ? ` (${e.course})` : ""}, grade ${e.gradeYear}, semester ${e.semester}.`
  );
  if (e.programme === "MYP" && e.criteria.length) {
    parts.push(
      `SEMESTER CRITERIA LEVELS (out of 8, decided by the teacher):\n` +
        e.criteria
          .map(
            (c) =>
              `- Criterion ${c.letter} (${c.name}): ${c.level ?? "not assessed"}` +
              (c.previous != null ? `; last semester ${c.previous}` : "") +
              (c.tasks.length ? `; tasks: ${c.tasks.join(", ")}` : "")
          )
          .join("\n")
    );
  }
  if (e.grade != null) {
    parts.push(`OVERALL GRADE: ${e.grade} out of 7. School descriptor: ${e.gradeDescriptor ?? ""}`);
  }
  parts.push(
    `SELF-DIRECTION (the school's ATL indicator, decided by the teacher): ${
      scale ? `${scale.level} (${scale.number} of 4): ${scale.meaning}` : "not decided yet"
    }`
  );
  parts.push(
    `ATL OBSERVATIONS THIS SEMESTER:\n${list(e.atl.map((a) => `${a.skill}, ${a.level} (${a.where}): ${a.note}`))}`
  );
  parts.push(
    `TASKS THIS SEMESTER (from the teacher's approved feedback):\n` +
      (e.tasks.length
        ? e.tasks
            .map(
              (t) =>
                `### ${t.title}\nStrengths: ${t.strengths.join(" ") || "(none recorded)"}\nTo improve: ${t.areas.join(" ") || "(none recorded)"}`
            )
            .join("\n")
        : "(no approved feedback this semester)")
  );
  parts.push(
    `RUBRIC STRANDS (highest band reached; what the next band asks for):\n${list(
      e.strands.map(
        (s) => `Criterion ${s.criterion}, ${s.strand}: reached ${s.reached ?? "not yet judged"}${s.next ? `; next: ${s.next}` : ""}`
      )
    )}`
  );
  parts.push(`LEARNING TARGETS THAT KEEP COMING UP:\n${list(e.targets)}`);
  parts.push(`KINDS OF MISTAKE SEEN MORE THAN ONCE:\n${list(e.mistakes)}`);
  parts.push(`NEXT STEPS ALREADY ACHIEVED:\n${list(e.stepsDone)}`);
  parts.push(`NEXT STEPS STILL OPEN:\n${list(e.stepsOpen)}`);
  parts.push(`THE TEACHER'S OWN NOTE:\n${e.teacherNote.trim() || "(none)"}`);
  return parts.join("\n\n");
}

/** The teacher's own rewrite of an early draft: second person, evidence with where it happened, forward-looking habits, a warm close. */
export const COMMENT_EXAMPLE =
  "{{NAME}}, you showed a clear strength in the Unit 1 Test, where you found both gradients from a graph, used them to work out the cost at each speed and explained what the difference meant. Across several tasks, marks were lost through wrong numbers placed in a correct formula and through answers with no working or reason. Your Criterion D tasks and the Unit 1 Test often ended with the final section blank, so plan your time and attempt every question, even if only to show the method. I know this semester was difficult due to your extended absence, but you get a fresh start in January, and if you put in the work as you did in the first unit, you are well equipped to succeed.";

export type Retry = { previous: string; length: number };

export function buildCommentPrompt(e: CommentEvidence, retry?: Retry): string {
  const retryBlock = retry
    ? `\n\nYOUR PREVIOUS DRAFT was ${retry.length} characters, outside the ${COMMENT_MIN}-${COMMENT_MAX} the school allows. Rewrite it to between ${COMMENT_AIM.min} and ${COMMENT_AIM.max} characters, keeping its substance:\n${retry.previous}`
    : "";
  return `You are helping a secondary school teacher write one student's end-of-semester report comment for ${e.subject}. The teacher reviews and edits it before it goes to the family.

PRIVACY: you do not know the student's name and must never invent one. Write the literal token {{NAME}} where the name goes; the teacher's computer puts the student's given name in afterwards. Mention {{NAME}} once: the comment opens "{{NAME}}, you ...".

EVIDENCE (everything you know about this student; do not add facts that are not here):
${evidenceBlock(e)}

THE SCHOOL'S RULES FOR THE COMMENT:
- Between ${COMMENT_MIN} and ${COMMENT_MAX} characters including spaces. Aim for ${COMMENT_AIM.min}-${COMMENT_AIM.max}.
- Always address the student: open with "{{NAME}}, you" and speak to them as "you" in every sentence. Never write about them in the third person ("{{NAME}} showed", "the student", "he", "she", "they").
- A balance of subject and ATL: about half on the subject (specific skills and concepts from the evidence, named in plain language) and about half on approaches to learning, consistent with the Self-Direction indicator above. Never name the indicator or its level; describe the behaviour (for example planning revision, checking work, persisting with unfamiliar problems, asking for help early).
- Personal: build on this student's own evidence, so it could not be pasted for anyone else. One concrete strength, with what showed it.
- Say where: whenever you refer to a specific instance (a piece of work, a strength shown, a mistake made), name the task it happened in, as it is titled in the evidence, for example "in your Unit 1 Test". Do not put the title in quotation marks. A habit seen across several tasks can be described without naming them all.
- Actionable and forward-looking: one or two next steps for next semester, each a habit or way of working the student can carry into new work (how to plan time, show working, check answers, justify), drawn from the open next steps, recurring targets, mistakes or the next band of a strand. The semester's tasks are finished: never give advice tied to a task already sat (not "In the Stats Unit Test, write what you add..."); name a past task only as evidence of what happened. Where a next step has already been achieved, acknowledge the progress.
- End looking forward, in the teacher's own voice where it helps ("I know...", "I look forward to..."): encouraging and realistic, with a fresh start next semester. If the teacher's note gives context (an absence, a difficult term, a change in effort), acknowledge it here with understanding, not as a criticism.
- Consistent with the levels: do not praise beyond what the levels and descriptors support, and do not be harsher than they are.
- Professional and warm, not effusive: no exclamation marks, no "amazing" or "fantastic", no "I am so proud".
- No comparison with other students or the class.
- Do not quote levels, grades, scores, rubric codes or "I can" statements.
- Plain, correct English. One paragraph.${retryBlock}


AN EXAMPLE THE TEACHER WROTE (for its voice and shape only: do not copy its content, which is about another student):
${COMMENT_EXAMPLE}

Reply with the comment only: no heading, no quotation marks, no notes.`;
}

/** The comment as one clean paragraph: no fences, quotes or "Comment:" label around it. */
export function cleanDraft(raw: string): string {
  let t = raw.trim();
  t = t.replace(/^```[a-z]*\s*/i, "").replace(/```$/, "").trim();
  t = t.replace(/^(teacher\s+)?comment\s*:\s*/i, "").trim();
  if (/^["“][\s\S]*["”]$/.test(t)) t = t.slice(1, -1).trim();
  return t.replace(/\s*\n\s*/g, " ").replace(/\s{2,}/g, " ").trim();
}
