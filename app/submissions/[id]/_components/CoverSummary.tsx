import type { AssessmentType, CriterionLevelRow, DpGradingQuestion, GradingQuestion, QuestionRow } from "@/lib/types";
import { effectiveLevel, effectivePoints } from "@/lib/assessment/ai-default";
import { pickFinal, sumQuestionMarks } from "@/lib/submissions/dp-calc";

function MarksTable({
  rows,
  pointsLabel,
}: {
  rows: { question: QuestionRow; points: number | null }[];
  pointsLabel: string;
}) {
  const total = rows.reduce((sum, r) => sum + (r.points ?? 0), 0);
  const maxTotal = rows.reduce((sum, r) => sum + r.question.max_points, 0);
  return (
    <table className="mt-3 w-full border-collapse text-sm">
      <thead>
        <tr className="border-b border-slate-300 text-left text-xs uppercase text-slate-500">
          <th className="py-1 pr-2">Question</th>
          <th className="py-1 pr-2">{pointsLabel}</th>
          <th className="py-1 pr-2">Max</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(({ question, points }) => (
          <tr key={question.id} className="border-b border-slate-100">
            <td className="py-1 pr-2">Q{question.number}</td>
            <td className="py-1 pr-2">{points ?? "—"}</td>
            <td className="py-1 pr-2">{question.max_points}</td>
          </tr>
        ))}
        <tr className="font-semibold">
          <td className="py-1 pr-2">Total</td>
          <td className="py-1 pr-2">{total}</td>
          <td className="py-1 pr-2">{maxTotal}</td>
        </tr>
      </tbody>
    </table>
  );
}

/** MYP and projects: points per question (when there are questions) and the levels. */
export function MypCoverSummary({
  questions,
  gradingByQuestionId,
  criterionLevels,
  assessmentType,
}: {
  /** Decides which AI pass stands in until the teacher decides (see ai-default.ts). */
  assessmentType?: AssessmentType | null;
  questions: QuestionRow[];
  gradingByQuestionId: Map<number, GradingQuestion>;
  criterionLevels: CriterionLevelRow[];
}) {
  const rows = questions.map((q) => {
    const g = gradingByQuestionId.get(q.id);
    return { question: q, points: g ? effectivePoints(g) : null };
  });
  const levelSummary = criterionLevels
    .map((cl) => `${cl.criterion}: ${effectiveLevel(cl, { assessment_type: assessmentType ?? null })}`)
    .join("  ·  ");
  return (
    <>
      {rows.length > 0 && <MarksTable rows={rows} pointsLabel="Points" />}
      {levelSummary && <p className="mt-2 text-sm font-medium text-slate-700">Level(s): {levelSummary}</p>}
    </>
  );
}

export function dpTotals(questions: QuestionRow[], gradingByQuestionId: Map<number, DpGradingQuestion>) {
  const rows = questions.map((q) => {
    const content = gradingByQuestionId.get(q.id);
    return { question: q, points: content ? sumQuestionMarks(content, q.dp_scheme, pickFinal) : null };
  });
  return {
    rows,
    total: rows.reduce((sum, r) => sum + (r.points ?? 0), 0),
    maxTotal: questions.reduce((sum, q) => sum + q.max_points, 0),
  };
}

/** DP: marks per question, the percentage and the grade 1–7. */
export function DpCoverSummary({
  questions,
  gradingByQuestionId,
  gradeFinal,
  pct,
}: {
  questions: QuestionRow[];
  gradingByQuestionId: Map<number, DpGradingQuestion>;
  gradeFinal: number | null;
  pct: number | null;
}) {
  const { rows, total, maxTotal } = dpTotals(questions, gradingByQuestionId);
  return (
    <>
      <MarksTable rows={rows} pointsLabel="Marks" />
      <p className="mt-2 text-sm font-medium text-slate-700">
        Marks: {total} / {maxTotal} · {pct !== null && <>{pct.toFixed(1)}% · </>}
        Grade: {gradeFinal ?? "—"} / 7
      </p>
    </>
  );
}
