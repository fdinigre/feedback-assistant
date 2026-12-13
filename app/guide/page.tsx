import Link from "next/link";
import { GLOSSARY } from "@/lib/glossary";

export const metadata = { title: "Guide · Feedback Assistant" };

const STEPS: { title: string; what: string; where: string; href: string }[] = [
  {
    title: "Create a class and add its students",
    what: "Give the class a name, then paste the roster. Each student gets a code, and the code is all the AI ever sees.",
    where: "Classes",
    href: "/classes",
  },
  {
    title: "Add two of your own feedback comments",
    what: "Paste two comments you have written before. Reports are then written in your voice instead of a generic one.",
    where: "Settings",
    href: "/settings",
  },
  {
    title: "Set up the assessment",
    what: "Say what is being assessed, add the questions and their points, give the answers to mark against, and mark where names are written so they are hidden.",
    where: "Assessments, then New assessment",
    href: "/assessments/new",
  },
  {
    title: "Upload the papers",
    what: "One scanned PDF per student, or the whole class in one PDF. Then match each paper to its student.",
    where: "The assessment's Upload step",
    href: "/assessments",
  },
  {
    title: "Let the app read and mark",
    what: "The app writes out each student's working, then marks it twice: once normally and once strictly. It never guesses at handwriting it cannot read: it looks a second time, more closely, then marks what it could read and flags the question for you to check.",
    where: "The assessment's Mark step",
    href: "/assessments",
  },
  {
    title: "Review each paper",
    what: "Check the marks, settle any question where the two readings disagree, edit the report, and approve. Nothing counts as a grade until you approve it.",
    where: "The assessment's Review step",
    href: "/assessments",
  },
  {
    title: "Share the feedback",
    what: "Download the reports and comments for the class, ready to give to students.",
    where: "The assessment's Share step",
    href: "/assessments",
  },
  {
    title: "See what the class needs next",
    what: "Each student's page gathers their levels and recurring mistakes over time, and the targets page shows what to teach next.",
    where: "Students and Targets to teach next",
    href: "/students",
  },
];

const TERMS: { word: string; meaning: string }[] = [
  { word: "Blank test", meaning: GLOSSARY.blankTest },
  { word: "Name mask", meaning: GLOSSARY.nameMask },
  { word: "Worked solution", meaning: GLOSSARY.workedSolution },
  { word: "Level thresholds", meaning: GLOSSARY.levelThresholds },
  { word: "Proposed mark", meaning: GLOSSARY.proposed },
  { word: "Conservative mark", meaning: GLOSSARY.conservative },
];

/** The whole journey on one page, for a teacher who did not build the app. */
export default function GuidePage() {
  return (
    <div className="max-w-3xl space-y-10 pb-16">
      <div>
        <h1 className="text-4xl font-semibold">How it works</h1>
        <p className="mt-2 text-[17px] text-slate-700">
          From a pile of scanned papers to marks and written feedback you have checked, in eight steps.
        </p>
      </div>

      <ol className="space-y-3">
        {STEPS.map((step, i) => (
          <li key={step.title} className="flex gap-4 rounded-lg border border-slate-200 bg-white p-5">
            <span
              aria-hidden
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 font-display text-base text-slate-700"
            >
              {i + 1}
            </span>
            <div className="min-w-0">
              <h2 className="text-lg font-semibold">{step.title}</h2>
              <p className="mt-1 text-sm text-slate-700">{step.what}</p>
              <p className="mt-2 text-sm">
                <Link href={step.href} className="font-medium text-blue-700 underline underline-offset-2">
                  {step.where}
                </Link>
              </p>
            </div>
          </li>
        ))}
      </ol>

      <section className="look-panel">
        <h2 className="text-2xl font-semibold">What is sent to the AI</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-slate-700">
          <li>Students are never named. Each has a code, and the app refuses to send anything that still contains a name from your class lists.</li>
          <li>The name on a scan is blacked out before the page is sent.</li>
          <li>Everything sent is logged first; you can read the log in Settings.</li>
        </ul>
      </section>

      <section className="look-panel">
        <h2 className="text-2xl font-semibold">Words the app uses</h2>
        <dl className="mt-3 space-y-3">
          {TERMS.map((t) => (
            <div key={t.word}>
              <dt className="font-medium text-slate-900">{t.word}</dt>
              <dd className="text-sm text-slate-700">{t.meaning}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
