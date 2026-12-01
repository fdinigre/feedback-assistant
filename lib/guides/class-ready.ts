import "server-only";

import type { ClassRow } from "@/lib/types";
import { getSubject } from "@/lib/profiles/subjects";
import { demoClassId } from "@/lib/demo/seed";
import { getSubjectGuide, guideYear, type SubjectGuideRow } from "./store";

/**
 * Whether a class still needs its subject guide. A class's criteria and level
 * descriptors come from its subject's IB guide, read once and checked by the
 * teacher, so a class with a subject is not ready for assessments until that
 * guide is confirmed. Classes from before subjects existed (no subject: the
 * original teacher's mathematics) and the demo class are left as they are.
 */
export function classGuideState(cls: ClassRow): { needed: boolean; guide: SubjectGuideRow | undefined } {
  const subject = getSubject(cls.subject);
  if (!subject) return { needed: false, guide: undefined };
  const guide = getSubjectGuide(subject.key, guideYear(subject.programme));
  const needed = guide?.status !== "confirmed" && cls.id !== demoClassId();
  return { needed, guide };
}
