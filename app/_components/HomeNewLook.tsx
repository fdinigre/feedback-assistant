import Link from "next/link";
import type {
  AssessmentProgressCard,
  ClassOverview,
  NeedsAttentionItem,
  WeekEntry,
} from "@/lib/dashboard/data";
import { AiStatusBanner } from "./AiStatusBanner";
import { DemoNotice } from "./DemoControls";

/** Work not yet graded, whichever of the three earlier stages it is waiting at. */
function toMark(card: AssessmentProgressCard): number {
  return card.toAssign + card.toTranscribe + card.toGrade;
}

const WAITING_STAGES = [
  ["toAssign", "to assign"],
  ["toTranscribe", "to transcribe"],
  ["toGrade", "to grade"],
] as const;

const CHIP = "rounded-md border-[1.5px] px-2.5 py-0.5 text-sm font-bold";
const CHIP_AMBER = `${CHIP} border-amber-300 bg-amber-100 text-amber-800`;
const CHIP_BLUE = `${CHIP} border-blue-300 bg-blue-100 text-blue-600`;
const CHIP_TEAL = `${CHIP} border-emerald-300 bg-emerald-100 text-emerald-800`;

function Stat({
  label,
  value,
  note,
  edge,
}: {
  label: string;
  value: string;
  note: string;
  /** The full border-l colour class, written out so Tailwind finds it. */
  edge: string;
}) {
  return (
    <div className={`rounded-lg border border-l-[6px] border-slate-200 bg-white px-6 py-5 ${edge}`}>
      <p className="text-[13px] font-extrabold uppercase tracking-wider text-slate-600">{label}</p>
      <p className="mt-1 text-4xl font-extrabold text-blue-700">{value}</p>
      <p className="mt-0.5 text-[15px] text-slate-600">{note}</p>
    </div>
  );
}

function shortDate(iso: string): string {
  return new Date(iso + "T00:00:00Z").toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

/**
 * The home page in the new look: the same facts as the usual one, laid out as
 * four numbers, the things that need you, a card per class and the week as a
 * table. Shown only while the trial switch in Settings is on.
 */
export function HomeNewLook({
  heading,
  waiting,
  needsAttention,
  iaLateCount,
  classes,
  current,
  nextAssessed,
  week,
  demo,
}: {
  heading: string;
  waiting: number;
  needsAttention: NeedsAttentionItem[];
  /** 0 when there is no DP class or nobody is late. */
  iaLateCount: number;
  classes: ClassOverview[];
  current: Map<number, AssessmentProgressCard>;
  nextAssessed: Map<number, WeekEntry>;
  week: WeekEntry[];
  demo: boolean;
}) {
  const cards = [...current.values()];
  const marking = cards.reduce((sum, c) => sum + toMark(c), 0);
  const reviewing = cards.reduce((sum, c) => sum + c.toReview, 0);
  const reviewed = cards.reduce((sum, c) => sum + c.reviewedCount, 0);
  const total = marking + reviewing + reviewed;

  return (
    <div className="space-y-7">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 rounded-lg border border-amber-200 bg-amber-50 px-6 py-3.5 text-amber-900">
        <h1 className="look-plain text-[17px]">{heading}</h1>
        <p className="text-[15px] font-semibold">
          {waiting === 0
            ? "Nothing is waiting on you."
            : `${waiting} thing${waiting === 1 ? " is" : "s are"} waiting on you.`}
        </p>
      </div>

      <AiStatusBanner />
      {demo && <DemoNotice />}

      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          label="Waiting on you"
          value={String(waiting)}
          note={waiting === 0 ? "nothing right now" : "listed just below"}
          edge="border-l-blue-700"
        />
        <Stat
          label="To review"
          value={String(reviewing)}
          note="graded, waiting for your check"
          edge="border-l-blue-400"
        />
        <Stat
          label="Still to mark"
          value={String(marking)}
          note="papers not graded yet"
          edge="border-l-amber-400"
        />
        <Stat
          label="Reviewed"
          value={total === 0 ? "–" : `${Math.round((100 * reviewed) / total)}%`}
          note={total === 0 ? "no assessment in progress" : `${reviewed} of ${total} papers in progress`}
          edge="border-l-emerald-500"
        />
      </div>

      {waiting > 0 && (
        <section className="space-y-3">
          <h2 className="text-[22px]">Needs you</h2>
          {needsAttention.map((item) => (
            <Link
              key={item.id}
              href={item.href}
              className="flex items-center justify-between gap-4 rounded-lg border border-amber-300 bg-white px-6 py-4 hover:bg-amber-50"
            >
              <span className="text-[17px] font-semibold leading-snug">{item.text}</span>
              <span className={`shrink-0 ${CHIP_AMBER}`}>Open</span>
            </Link>
          ))}
          {iaLateCount > 0 && (
            <Link
              href="/ia"
              className="flex items-center justify-between gap-4 rounded-lg border border-amber-300 bg-white px-6 py-4 hover:bg-amber-50"
            >
              <span className="text-[17px] font-semibold leading-snug">
                {iaLateCount} student{iaLateCount === 1 ? " is" : "s are"} late on their next exploration
                milestone
              </span>
              <span className={`shrink-0 ${CHIP_AMBER}`}>Open IA</span>
            </Link>
          )}
        </section>
      )}

      {classes.length > 0 && (
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="look-bar flex flex-wrap items-center justify-between gap-x-6 gap-y-2 bg-blue-700 px-6 py-4 text-white">
            <h2 className="text-xl">Where each class is</h2>
            <p className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-blue-100">
              <span>
                <span aria-hidden className="mr-1.5 inline-block h-3 w-3 rounded-sm bg-amber-400" />
                still to mark
              </span>
              <span>
                <span aria-hidden className="mr-1.5 inline-block h-3 w-3 rounded-sm bg-blue-400" />
                to review
              </span>
              <span>
                <span aria-hidden className="mr-1.5 inline-block h-3 w-3 rounded-sm bg-emerald-500" />
                reviewed
              </span>
            </p>
          </div>
          <div className="grid gap-5 p-6 sm:grid-cols-2 xl:grid-cols-3">
            {classes.map((c) => {
              const card = current.get(c.id);
              const next = nextAssessed.get(c.id);
              const done = card ? toMark(card) + card.toReview === 0 : false;
              return (
                <article key={c.id} className="rounded-lg border border-slate-200 p-5">
                  <div className="flex items-baseline justify-between gap-3">
                    <h3 className="text-lg font-bold">
                      <Link href={`/classes/${c.id}`} className="hover:underline">
                        {c.name}
                      </Link>
                    </h3>
                    <span className="text-sm text-slate-600">
                      {c.studentCount} student{c.studentCount === 1 ? "" : "s"}
                    </span>
                  </div>
                  {card ? (
                    <>
                      <p className="mt-1.5 text-[15px] text-slate-700">
                        <Link href={`/assessments/${card.id}/submissions`} className="hover:underline">
                          {card.title}
                        </Link>
                        {card.criteria.length > 0 &&
                          ` · Criteri${card.criteria.length === 1 ? "on" : "a"} ${card.criteria.join(" & ")}`}
                      </p>
                      <div className="mt-3.5 flex h-2.5 gap-[3px] overflow-hidden rounded bg-slate-100">
                        {toMark(card) > 0 && <div className="bg-amber-400" style={{ flex: toMark(card) }} />}
                        {card.toReview > 0 && <div className="bg-blue-400" style={{ flex: card.toReview }} />}
                        {card.reviewedCount > 0 && (
                          <div className="bg-emerald-500" style={{ flex: card.reviewedCount }} />
                        )}
                      </div>
                      <p className="mt-3 flex flex-wrap items-center gap-2">
                        {WAITING_STAGES.map(([key, label]) =>
                          card[key] === 0 ? null : (
                            <Link
                              key={key}
                              href={`/assessments/${card.id}/submissions`}
                              className={`${CHIP_AMBER} hover:underline`}
                            >
                              {card[key]} {label}
                            </Link>
                          )
                        )}
                        {card.toReview > 0 && (
                          <Link
                            href={`/assessments/${card.id}/submissions`}
                            className={`${CHIP_BLUE} hover:underline`}
                          >
                            {card.toReview} to review
                          </Link>
                        )}
                        {card.reviewedCount > 0 && (
                          <span className={CHIP_TEAL}>{card.reviewedCount} reviewed</span>
                        )}
                        {card.absentCount > 0 && (
                          <span className="text-sm text-slate-600">{card.absentCount} absent</span>
                        )}
                      </p>
                      {done && next && (
                        <p className="mt-2 text-sm text-slate-600">
                          Next assessed: {next.topic} · {shortDate(next.date)}
                        </p>
                      )}
                    </>
                  ) : (
                    <p className="mt-1.5 text-[15px] text-slate-600">
                      Nothing in progress.{" "}
                      {c.mapCount < c.studentCount || c.cat4Count < c.studentCount ? (
                        <Link href={`/classes/${c.id}#import`} className="underline underline-offset-2">
                          MAP {c.mapCount}/{c.studentCount} · CAT4 {c.cat4Count}/{c.studentCount}
                        </Link>
                      ) : (
                        <>
                          MAP {c.mapCount}/{c.studentCount} · CAT4 {c.cat4Count}/{c.studentCount}
                        </>
                      )}
                    </p>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      )}

      {week.length > 0 && (
        <section className="overflow-hidden rounded-lg border border-slate-200 bg-white">
          <div className="px-6 pb-3.5 pt-4">
            <h2 className="text-xl">This week</h2>
            <p className="mt-1 text-[15px] text-slate-600">From the year plans you have loaded.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-[15px]">
              <thead>
                <tr>
                  <th scope="col" className="w-[14%]">Day</th>
                  <th scope="col">Topic</th>
                  <th scope="col" className="w-[24%]">Class</th>
                  <th scope="col" className="w-[16%]">Assessed</th>
                </tr>
              </thead>
              <tbody>
                {week.map((entry) => {
                  const [, , day] = entry.date.split("-").map(Number);
                  const weekday = new Date(entry.date + "T00:00:00Z").toLocaleDateString("en-GB", {
                    weekday: "short",
                    timeZone: "UTC",
                  });
                  return (
                    <tr key={entry.id} className="border-b border-slate-100 last:border-b-0">
                      <th scope="row" className="px-6 font-semibold">
                        {weekday} {day}
                      </th>
                      <td className={entry.criteria.length > 0 ? "px-3 font-bold" : "px-3"}>{entry.topic}</td>
                      <td className="px-3 text-slate-700">{entry.className}</td>
                      <td className="px-3">
                        {entry.criteria.length > 0 && (
                          <span className={CHIP_BLUE}>
                            Criteri{entry.criteria.length === 1 ? "on" : "a"} {entry.criteria.join(" & ")}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
