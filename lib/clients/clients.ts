import "server-only";

import fs from "node:fs";
import {
  getClassPersonas,
  getProjectWork,
  getStudent,
  getStudentClient,
  getTaskDocument,
  listAssessments,
  listSubmissionDocuments,
  listSubmissions,
  listTaskDocuments,
  saveClassPersonas,
  upsertStudentClient,
} from "@/lib/db/queries";
import type { Persona, StudentClientRow, TaskDocumentRow } from "@/lib/types";
import { extractDocxText, extractPdfPageTexts } from "@/lib/assessment/extract-text";
import { resolveStoredPath } from "@/lib/assessment/file-paths";
import { removeRosterNames } from "@/lib/assessment/task-documents";
import { getForbiddenNames, scrubOutput } from "@/lib/pipeline/guards";
import { runClaudeJson } from "@/lib/pipeline/run";
import { renderReading } from "@/lib/project/render";
import { isProject } from "@/lib/assessment/course";
import { closestOption, describeClient, restorePersonaName } from "./match";

/** How much of a student's work the client finder reads: the opening pages carry the client. */
const WORK_CHARS = 12000;

/** The task documents across a class's assessments that could be its persona library, likeliest first. */
export function personaLibraryCandidates(classId: number): TaskDocumentRow[] {
  const docs = listAssessments()
    .filter((a) => a.class_id === classId)
    .flatMap((a) => listTaskDocuments(a.id))
    .filter((d) => d.text.trim() !== "");
  const seen = new Set<string>();
  const unique = docs.filter((d) => (seen.has(d.original_name) ? false : (seen.add(d.original_name), true)));
  return unique.sort((a, b) => Number(/persona/i.test(b.original_name)) - Number(/persona/i.test(a.original_name)));
}

/** The original file's text, read here, for names the stored copy had taken out. */
async function originalText(doc: TaskDocumentRow): Promise<string> {
  const file = resolveStoredPath(doc.file_path);
  if (!file || !fs.existsSync(file)) return "";
  try {
    if (/\.docx$/i.test(file)) return await extractDocxText(file);
    if (/\.pdf$/i.test(file)) return extractPdfPageTexts(file).join("\n");
  } catch {
    // the stored text is used as it is
  }
  return "";
}

/**
 * Reads the personas out of a persona library document once per class: names,
 * fixed facts, and the career / city / complication options the dropdowns offer.
 */
export async function readPersonaLibrary(classId: number, taskDocumentId: number): Promise<Persona[]> {
  const doc = getTaskDocument(taskDocumentId);
  if (!doc) throw new Error("That document is no longer on file.");
  const forbiddenNames = getForbiddenNames(classId);
  const text = removeRosterNames(doc.text).text.slice(0, 40000);
  const parsed = await runClaudeJson<{ personas?: unknown }>({
    purpose: "client-personas",
    forbiddenNames,
    prompt: `This is a course's persona library: the fictional clients students are assigned and work with all
year. List every persona in it.

${text}

For each persona return:
- "name": the full name exactly as printed (if part of it is printed as "[name]", keep "[name]" there),
- "age": as printed, or null,
- "income": the monthly income as printed, or null,
- "facts": ONE line with the fixed facts that matter for planning — savings, debts, housing, the goal or
  consultation question — in the library's words, short,
- "careers", "cities", "complications": the options a student customises the persona with, each exactly
  as printed (keep a complication's "(a)" label). Empty lists where the library gives none.

Return ONLY strict JSON, no prose, no code fences:
{ "personas": [ { "name": "<string>", "age": "<string|null>", "income": "<string|null>", "facts": "<string>",
  "careers": ["<string>"], "cities": ["<string>"], "complications": ["<string>"] } ] }`,
  });
  const list = Array.isArray(parsed.personas) ? parsed.personas : [];
  const original = await originalText(doc);
  const strings = (v: unknown) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean) : []);
  const personas: Persona[] = list
    .map((raw) => raw as Record<string, unknown>)
    .filter((p) => typeof p.name === "string" && p.name.trim())
    .map((p) => ({
      name: restorePersonaName(String(p.name).trim(), original),
      age: p.age == null ? null : String(p.age),
      income: p.income == null ? null : String(p.income),
      facts: String(p.facts ?? "").trim(),
      careers: strings(p.careers),
      cities: strings(p.cities),
      complications: strings(p.complications),
    }));
  if (personas.length === 0) throw new Error("No personas could be read from that document.");
  saveClassPersonas(classId, doc.original_name, personas);
  return personas;
}

/** The opening of a student's latest project in this class, names taken out; "" when there is none. */
function workForClientFinder(studentId: number, classId: number): { text: string; assessmentTitle: string } {
  const assessments = listAssessments()
    .filter((a) => a.class_id === classId && isProject(a))
    .sort((a, b) => (b.date ?? b.created_at).localeCompare(a.date ?? a.created_at));
  for (const assessment of assessments) {
    const submission = listSubmissions(assessment.id).find((s) => s.student_id === studentId && s.status !== "absent");
    if (!submission) continue;
    const work = getProjectWork(submission.id);
    if (work) return { text: renderReading(work.reading).slice(0, WORK_CHARS), assessmentTitle: assessment.title };
    // Not read yet: the files' own text is enough to find a client.
    const parts: string[] = [];
    listSubmissionDocuments(submission.id).forEach((d, i) => {
      if (d.kind === "pdf") {
        const file = resolveStoredPath(d.file_path);
        if (!file || !fs.existsSync(file)) return;
        try {
          extractPdfPageTexts(file)
            .slice(0, 4)
            .forEach((t, p) => parts.push(`--- Document ${i + 1}, page ${(d.first_page ?? 1) + p} ---\n${t.trim()}`));
        } catch {
          // a PDF that can't be read gives nothing
        }
      } else if (d.text.trim()) {
        parts.push(`--- Document ${i + 1} ---\n${d.text.trim().slice(0, 4000)}`);
      }
    });
    const text = parts.join("\n\n").trim();
    if (text) return { text: removeRosterNames(text).text.slice(0, WORK_CHARS), assessmentTitle: assessment.title };
  }
  return { text: "", assessmentTitle: "" };
}

export type FindClientResult =
  | { status: "found"; client: StudentClientRow }
  | { status: "kept"; reason: string }
  | { status: "none"; reason: string };

/**
 * Finds the client a student is working with in their latest project and fills
 * in the dropdowns. A client the teacher set or confirmed is never overwritten.
 */
export async function findStudentClient(studentId: number): Promise<FindClientResult> {
  const student = getStudent(studentId);
  if (!student) throw new Error("Student not found.");
  const existing = getStudentClient(studentId);
  if (existing?.source === "teacher") return { status: "kept", reason: "set by you" };
  const personas = getClassPersonas(student.class_id)?.personas ?? [];
  const { text, assessmentTitle } = workForClientFinder(studentId, student.class_id);
  if (!text) return { status: "none", reason: "no project files to read" };

  const forbiddenNames = getForbiddenNames(student.class_id);
  // Persona names are fictional, but one may share a student's first name: out it goes.
  const scrub = (s: string) => removeRosterNames(s).text;
  const personaList = personas
    .map(
      (p, i) =>
        `${i + 1}. ${scrub(p.name)}${p.age ? `, ${p.age}` : ""}${p.income ? `, ${p.income}` : ""}
   careers: ${p.careers.map(scrub).join(" | ") || "—"}
   cities: ${p.cities.map(scrub).join(" | ") || "—"}
   complications: ${p.complications.map(scrub).join(" | ") || "—"}`
    )
    .join("\n");

  const parsed = await runClaudeJson<{
    persona?: number | null;
    career?: string | null;
    city?: string | null;
    complication?: string | null;
    notes?: string | null;
    evidence?: string | null;
  }>({
    purpose: "client-find",
    forbiddenNames,
    prompt: `A student works all year as an advisor to one fictional client. Below is the opening of their latest
project ("${scrub(assessmentTitle)}"). Find WHO their client is and how the student customised them.

${personas.length > 0 ? `THE PERSONAS STUDENTS ARE ASSIGNED (a "[name]" stands for a first name taken out):\n${personaList}\n` : "No persona list is on file: describe the client from the work alone.\n"}
THE STUDENT'S WORK (names of real people taken out):
${text}

Return:
- "persona": the NUMBER of the persona above the client is (match on the surname, age, income and facts —
  a first name may show as "[name]"), or null if none fits or no list is given,
- "career", "city", "complication": what the work says, copying the option's wording exactly when it is one
  of that persona's options, else as the work says it; null when the work does not say,
- "notes": anything else about the client the student settled that a teacher would want to remember (a
  changed figure, a specific goal), in one short line, or null,
- "evidence": where in the work this is stated, e.g. "Document 2, page 3".
Never write a real person's name.

Return ONLY strict JSON, no prose, no code fences:
{ "persona": <number|null>, "career": "<string|null>", "city": "<string|null>", "complication": "<string|null>",
  "notes": "<string|null>", "evidence": "<string|null>" }`,
  });

  const index = typeof parsed.persona === "number" ? parsed.persona - 1 : -1;
  const persona = personas[index];
  const clean = (v: unknown) => (v == null || String(v).trim() === "" ? null : scrubOutput(String(v), forbiddenNames).text.trim());
  const career = clean(parsed.career);
  const city = clean(parsed.city);
  const complication = clean(parsed.complication);
  const client = upsertStudentClient({
    student_id: studentId,
    persona: persona?.name ?? null,
    career: persona ? (closestOption(career, persona.careers) ?? career) : career,
    city: persona ? (closestOption(city, persona.cities) ?? city) : city,
    complication: persona ? (closestOption(complication, persona.complications) ?? complication) : complication,
    notes: clean(parsed.notes),
    source: "found",
    evidence: clean(parsed.evidence) ? `${clean(parsed.evidence)} of "${assessmentTitle}"` : null,
  });
  if (!client.persona && !client.career && !client.city && !client.complication) {
    return { status: "none", reason: "no client found in the work" };
  }
  return { status: "found", client };
}

/**
 * The student's client as the graders and the report writer are told it, roster
 * names taken out; "" when none is on file. A found one not yet confirmed is
 * still used, marked as such.
 */
export function clientPromptBlock(studentId: number): string {
  const student = getStudent(studentId);
  const client = getStudentClient(studentId);
  if (!student || !client || (!client.persona && !client.career && !client.city && !client.complication)) return "";
  const persona = getClassPersonas(student.class_id)?.personas.find((p) => p.name === client.persona);
  const line = removeRosterNames(describeClient(client, persona)).text;
  return `THIS STUDENT'S CLIENT — ${
    client.source === "teacher" ? "set by the teacher; take it as given" : "read from the student's earlier work, not yet confirmed by the teacher"
  }:
${line}
`;
}
