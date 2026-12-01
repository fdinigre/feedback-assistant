import "server-only";

// Which internal assessment a class's IA pages are for: its criteria, maximum
// marks, total and rubric. Mathematics is the first scheme: the five Exploration
// criteria out of 20 and the teacher's annotated rubric, exactly as always.
// Another Diploma subject takes its criteria and rubric from its subject guide,
// once the teacher has uploaded and confirmed it on the class page.

import fs from "node:fs";
import path from "node:path";

import { getClass, getStudent } from "@/lib/db/queries";
import { getSubjectGuide } from "@/lib/guides/store";
import { getSubject } from "@/lib/profiles/subjects";
import { IA_CRITERIA, type ClassRow } from "@/lib/types";
import { renderGuideRubric } from "./guide-rubric";

export type IaCriterionDef = { key: string; name: string; max: number };

export type IaSchemeInfo = {
  /** True for mathematics (or a class with no subject): everything as it always was. */
  mathematics: boolean;
  /** "Mathematics", "Physics". */
  subjectLabel: string;
  /** "Exploration", "Scientific investigation". */
  name: string;
  criteria: IaCriterionDef[];
  total: number;
  /** The rubric text the prompts and screens read; null until there is one to use. */
  rubric: string | null;
  /**
   * Whether the AI can give IA feedback for this class yet, and if not, why — in
   * words for the teacher. Another subject needs its confirmed guide.
   */
  ready: boolean;
  notReadyReason: string | null;
};

const EXPLORATION_RUBRIC = path.join(process.cwd(), "specs", "reference", "exploration-rubric-sl-v1.4.txt");

function mathsScheme(): IaSchemeInfo {
  return {
    mathematics: true,
    subjectLabel: "Mathematics",
    name: "Exploration",
    criteria: IA_CRITERIA.map((c) => ({ key: c.key, name: c.name, max: c.max })),
    total: 20,
    rubric: fs.readFileSync(EXPLORATION_RUBRIC, "utf-8"),
    ready: true,
    notReadyReason: null,
  };
}

export function iaSchemeForClass(cls: Pick<ClassRow, "subject"> | null | undefined): IaSchemeInfo {
  const subject = getSubject(cls?.subject);
  if (!subject || subject.mathematics) return mathsScheme();

  const guide = getSubjectGuide(subject.key, "DP");
  const confirmed = guide?.status === "confirmed" && guide.content.criteria.length > 0 ? guide.content : null;
  const criteria: IaCriterionDef[] = confirmed
    ? confirmed.criteria.map((c) => ({ key: c.key, name: c.name, max: c.max }))
    : (subject.ia?.criteria ?? []).map((c) => ({ ...c }));
  const total = criteria.reduce((sum, c) => sum + c.max, 0);
  const name = subject.ia?.name ?? "Internal assessment";
  const rubric = confirmed ? renderGuideRubric(confirmed, `IB ${subject.label}: ${name}`, total) : null;
  return {
    mathematics: false,
    subjectLabel: subject.label,
    name,
    criteria,
    total,
    rubric,
    // Ready once the guide's IA criteria are confirmed: the rubric is taken from them.
    ready: Boolean(confirmed),
    notReadyReason: confirmed
      ? null
      : `Upload the ${subject.label} guide on the class page and confirm its IA criteria; the IA rubric is taken from it.`,
  };
}

export function iaSchemeForStudent(studentId: number): IaSchemeInfo {
  const student = getStudent(studentId);
  return iaSchemeForClass(student ? getClass(student.class_id) : undefined);
}

/** Thrown before any AI call for a class whose IA feedback is not available yet. */
export class IaNotReadyError extends Error {}

/** The scheme for a student, or an IaNotReadyError saying what is missing. */
export function requireIaScheme(studentId: number): IaSchemeInfo {
  const scheme = iaSchemeForStudent(studentId);
  if (!scheme.ready) throw new IaNotReadyError(scheme.notReadyReason ?? "IA feedback is not available for this class.");
  return scheme;
}
