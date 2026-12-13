// Re-injects the real student name into AI-generated IA text, mirroring
// lib/render/names.ts's injectName (which only covers ReportSections' shape).
// Pure module (no "server-only") — reused both server-side (initial page
// render) and client-side (immediately after a fresh "Generate" response,
// before the next full page refresh).

import { injectName } from "@/lib/render/names";
import type { IaCriterionMark, IaDraftFeedback, IaFinalMarks } from "@/lib/types";

export function injectNameDraftFeedback(
  fb: IaDraftFeedback,
  studentName: string,
  pseudonym?: string
): IaDraftFeedback {
  const n = (t: string) => injectName(t, studentName, pseudonym);
  return {
    ...(fb.mathCheck
      ? {
          mathCheck: {
            ...fb.mathCheck,
            checkedSummary: n(fb.mathCheck.checkedSummary),
            uncheckable: fb.mathCheck.uncheckable.map(n),
            findings: fb.mathCheck.findings.map((f) => ({
              ...f,
              quote: n(f.quote),
              location: n(f.location),
              teacherNote: n(f.teacherNote),
              studentNote: n(f.studentNote),
            })),
          },
        }
      : {}),
    ...(fb.mathCheckError ? { mathCheckError: fb.mathCheckError } : {}),
    summary: injectName(fb.summary, studentName, pseudonym),
    toddleComment: fb.toddleComment
      ? injectName(fb.toddleComment, studentName, pseudonym)
      : fb.toddleComment,
    // Everything on a criterion is carried as it is (the teacher's own highlights, a
    // removed quote …); only the text fields get the name back. Listing fields one by one
    // here once dropped every field it did not name, and the next save lost them.
    criteria: fb.criteria.map((c) => ({
      ...c,
      criterion: c.criterion,
      level: c.level ?? 0,
      evidence: (c.evidence ?? []).map((e) => ({
        ...e,
        quote: injectName(e.quote, studentName, pseudonym),
        location: injectName(e.location, studentName, pseudonym),
        ...(e.why ? { why: injectName(e.why, studentName, pseudonym) } : {}),
      })),
      ...(c.ownHighlights
        ? {
            ownHighlights: c.ownHighlights.map((h) => ({
              ...h,
              comment: injectName(h.comment ?? "", studentName, pseudonym),
              ...(h.quote ? { quote: injectName(h.quote, studentName, pseudonym) } : {}),
            })),
          }
        : {}),
      strengths: c.strengths.map((s) => injectName(s, studentName, pseudonym)),
      gaps: c.gaps.map((s) => injectName(s, studentName, pseudonym)),
      suggestions: c.suggestions.map((s) => injectName(s, studentName, pseudonym)),
      checklist: (c.checklist ?? []).map((m) => ({
        ...m,
        quote: m.quote ? injectName(m.quote, studentName, pseudonym) : m.quote,
        location: m.location ? injectName(m.location, studentName, pseudonym) : m.location,
        comment: m.comment ? injectName(m.comment, studentName, pseudonym) : m.comment,
        why: m.why ? injectName(m.why, studentName, pseudonym) : m.why,
      })),
      ...(c.teacherComment !== undefined
        ? { teacherComment: injectName(c.teacherComment, studentName, pseudonym) }
        : {}),
      ...(c.studentFeedback !== undefined
        ? { studentFeedback: injectName(c.studentFeedback, studentName, pseudonym) }
        : {}),
    })),
    ...(fb.generatedAt !== undefined ? { generatedAt: fb.generatedAt } : {}),
    ...(fb.mathCheckedAtGeneration !== undefined ? { mathCheckedAtGeneration: fb.mathCheckedAtGeneration } : {}),
    ...(fb.studentFeedbackAt ? { studentFeedbackAt: fb.studentFeedbackAt } : {}),
    ...(fb.studentMerges
      ? { studentMerges: fb.studentMerges.map((g) => ({ ...g, comment: injectName(g.comment, studentName, pseudonym) })) }
      : {}),
    ...(fb.studentMergesAt ? { studentMergesAt: fb.studentMergesAt } : {}),
  };
}

function injectNameCriterionMark(
  c: IaCriterionMark,
  studentName: string,
  pseudonym?: string
): IaCriterionMark {
  return {
    criterion: c.criterion,
    proposed: c.proposed,
    final: c.final,
    evidence: c.evidence.map((e) => ({
      ...e, // removed, own and a drawn box ride along
      quote: injectName(e.quote, studentName, pseudonym),
      location: injectName(e.location, studentName, pseudonym),
      ...(e.why ? { why: injectName(e.why, studentName, pseudonym) } : {}),
    })),
    justification: injectName(c.justification, studentName, pseudonym),
  };
}

export function injectNameFinalMarks(
  marks: IaFinalMarks,
  studentName: string,
  pseudonym?: string
): IaFinalMarks {
  return {
    // The math recheck and the follow-up ride along untouched: the screen shows
    // them and saves them back with the marks.
    ...marks,
    total: marks.total,
    criteria: marks.criteria.map((c) => injectNameCriterionMark(c, studentName, pseudonym)),
    toddleComment: marks.toddleComment
      ? injectName(marks.toddleComment, studentName, pseudonym)
      : marks.toddleComment,
    authenticity: marks.authenticity
      ? {
          level: marks.authenticity.level,
          notes: (marks.authenticity.notes ?? []).map((n) =>
            injectName(n, studentName, pseudonym)
          ),
        }
      : marks.authenticity,
  };
}
