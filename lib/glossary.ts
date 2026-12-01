// One place for the words the app uses that a new teacher has not met yet.
// Each is a sentence or two, in plain language, shown behind a "?" beside the word.

export const GLOSSARY = {
  blankTest:
    "The test paper as you hand it out, with nothing written on it. The app reads it to propose the list of questions and their points, so you do not type them in.",
  nameMask:
    "A box you draw over the place where students write their name. That area is blacked out on every scan before the page is sent to the AI, so no name leaves your computer.",
  levelThresholds:
    "How many points a student needs, among the questions at each level, to be given that level. You set them once per test, the way you would on your own markscheme.",
  workedSolution:
    "Your own answers and working for the test. The app marks every paper against this, so the more it shows of the method you expect, the closer the marking is to yours.",
  answerKey: "The correct answers for the test. The app marks every paper against this.",
  proposed:
    "The mark from the first reading of the student's work. It must point to something the student wrote for every point it gives.",
  conservative:
    "The mark from a second, stricter reading that can only take points away. Where the two differ, you choose; until you do, the stricter mark is the one that counts.",
} as const;

export type GlossaryTerm = keyof typeof GLOSSARY;
