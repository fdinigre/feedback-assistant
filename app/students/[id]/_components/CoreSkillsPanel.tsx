import Link from "next/link";

import {
  COUNT_CHIP_AMBER,
  COUNT_CHIP_GREY,
  COUNT_CHIP_RED,
  MarkingQuotes,
  StoppedNote,
} from "@/app/students/_components/CommonMistakes";
import { PRIOR_KNOWLEDGE_SKILL_IDS } from "@/lib/errors/core-skills";
import type { CoreSkillStanding } from "@/lib/students/patterns";
import type { TargetTrend } from "@/lib/targets/trends";

/**
 * Only what has come up on two or more tasks: that is a habit worth the student
 * page. A slip seen on one task belongs to that task, so it is counted here and
 * linked to the task's page (where the class view lists it) instead of shown.
 */
function TargetGroups({ targets }: { targets: TargetTrend[] }) {
  const recurring = targets.filter((t) => t.assessmentIds.length >= 2);
  const once = targets.filter((t) => t.assessmentIds.length < 2);

  // One-task targets, grouped by the task they happened on.
  const onceByTask = new Map<number, { title: string; count: number }>();
  for (const t of once) {
    const id = t.assessmentIds[0];
    const entry = onceByTask.get(id) ?? { title: t.assessmentTitles[0], count: 0 };
    entry.count += 1;
    onceByTask.set(id, entry);
  }

  return (
    <div className="space-y-3">
      {recurring.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2">
          {recurring.map((t) => (
            <li key={t.id} className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="text-[15px] font-medium leading-snug">{t.statement}</p>
                <span className={t.mistakes >= 3 ? COUNT_CHIP_RED : COUNT_CHIP_AMBER}>
                  Missed {t.mistakes === 2 ? "twice" : `${t.mistakes} times`}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                {t.skillName} · <span className="look-hide">{t.mistakes} mistakes · </span>
                {t.assessmentTitles.join(", ")}
              </p>
              <StoppedNote lastSeen={t.lastSeen} papersSince={t.papersSince ?? 0} />
              <MarkingQuotes quotes={[...new Set(t.notes.map((n) => n.quote))].slice(0, 6)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-600">
          No prior-knowledge target has come up on more than one task yet.
        </p>
      )}
      {onceByTask.size > 0 && (
        <p className="text-xs text-slate-500">
          Also seen on one task only, listed on that task&rsquo;s page:{" "}
          {[...onceByTask.entries()].map(([id, { title, count }], i) => (
            <span key={id}>
              {i > 0 && ", "}
              <Link href={`/assessments/${id}`} className="underline underline-offset-2">
                {title}
              </Link>{" "}
              ({count})
            </span>
          ))}
          .
        </p>
      )}
    </div>
  );
}

/** Skills that have no targets (graphing, units, notation...): by skill, recurring only. */
function SkillGroups({ skills }: { skills: CoreSkillStanding[] }) {
  const recurring = skills.filter((s) => s.assessmentTitles.length >= 2);
  const once = skills.length - recurring.length;
  return (
    <div className="space-y-3">
      {recurring.length > 0 ? (
        <ul className="grid gap-4 sm:grid-cols-2">
          {recurring.map((s) => (
            <li key={s.id} className="rounded-lg border border-slate-200 bg-white p-4">
              <div className="flex items-start justify-between gap-3">
                <p className="text-[15px] font-medium leading-snug">{s.name}</p>
                <span className={COUNT_CHIP_GREY}>
                  {s.questions} question{s.questions === 1 ? "" : "s"}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-slate-500">
                <span className="look-hide">
                  {s.questions} question{s.questions === 1 ? "" : "s"} ·{" "}
                </span>
                {s.assessmentTitles.join(", ")}
              </p>
              <StoppedNote lastSeen={s.lastSeen} papersSince={s.papersSince} />
              <MarkingQuotes quotes={s.quotes} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-slate-600">None of these has come up on more than one task yet.</p>
      )}
      {once > 0 && (
        <p className="text-xs text-slate-500">
          {once} more seen on one task only, listed on that task&rsquo;s page.
        </p>
      )}
    </div>
  );
}

/**
 * Prior-knowledge learning targets, each a fixed "I can" statement the student's
 * marking notes were matched to, so the same slip reads the same for every
 * student. A target on two or more tasks is the thing to keep an eye on all year,
 * whatever the next unit is about.
 */
export function CoreSkillsPanel({
  skills,
  targets,
  scanned,
  graded,
  unsorted,
}: {
  /** Skill-level standings: used for the skills that have no targets, and to spot unmatched notes. */
  skills: CoreSkillStanding[];
  /** This student's mistakes by fixed target. */
  targets: TargetTrend[];
  /** Graded papers that have been through the skills pass, out of `graded`. */
  scanned: number;
  graded: number;
  /** Tasks whose paper has not been through the skills pass yet: each a link to run it. */
  unsorted: { assessmentId: number; title: string }[];
}) {
  // "Sort the mistakes" runs from an assessment's submissions page, so that is
  // where each of these goes.
  const unsortedLinks = unsorted.map((t, i) => (
    <span key={t.assessmentId}>
      {i > 0 && ", "}
      <Link href={`/assessments/${t.assessmentId}/submissions`} className="underline underline-offset-2">
        {t.title}
      </Link>
    </span>
  ));

  if (graded === 0) {
    return <p className="text-sm text-slate-500">No graded work yet.</p>;
  }
  if (scanned === 0) {
    return (
      <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
        Not sorted yet. These are read from the marking once a paper has been through
        &ldquo;Sort the mistakes&rdquo; on its assessment&rsquo;s submissions page: {unsortedLinks}.
      </p>
    );
  }

  const other = skills.filter((s) => !PRIOR_KNOWLEDGE_SKILL_IDS.has(s.id));
  // Prior-knowledge notes that have no target yet (the saved mistakes are matched
  // from the Targets page): say so rather than show an empty section.
  const waiting = skills.some((s) => PRIOR_KNOWLEDGE_SKILL_IDS.has(s.id)) && targets.length === 0;

  return (
    <div className="space-y-4">
      {targets.length > 0 ? (
        <TargetGroups targets={targets} />
      ) : waiting ? (
        <p className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-sm text-slate-600">
          This student&rsquo;s mistakes have not been matched to learning targets yet. Match them from the{" "}
          <Link href="/targets" className="underline underline-offset-2">
            Targets page
          </Link>
          .
        </p>
      ) : (
        <p className="text-sm text-slate-600">
          No prior-knowledge target has cost marks on the papers sorted so far.
        </p>
      )}
      {other.length > 0 && (
        <details className="rounded-lg border border-slate-200 bg-white p-4">
          <summary className="cursor-pointer text-sm font-semibold text-slate-700">
            Other skills that cost marks ({other.filter((o) => o.assessmentTitles.length >= 2).length})
            <span className="ml-2 font-normal text-slate-500">
              graphing, units, notation, calculator use
            </span>
          </summary>
          <div className="mt-4">
            <SkillGroups skills={other} />
          </div>
        </details>
      )}
      {scanned < graded && (
        <p className="text-xs text-slate-500">
          From {scanned} of {graded} graded papers. Not sorted yet: {unsortedLinks}.
        </p>
      )}
    </div>
  );
}
