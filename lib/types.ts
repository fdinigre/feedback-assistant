// Shared types for the MYP Math Feedback Assistant.
// Feature agents should code against these shapes rather than re-deriving them.

// ---------------------------------------------------------------------------
// JSON-encoded value shapes (stored as TEXT columns, parsed/stringified at
// the query-helper boundary in lib/db/queries.ts)
// ---------------------------------------------------------------------------

export type TranscriptStep = {
  text: string;
  confident: boolean;
  /**
   * The teacher has said this line is not part of the answer — scratch working,
   * a false start, something from another question. The text is kept so the
   * record of what was on the page survives, but grading never sees it.
   *
   * This is deliberately NOT the same as an unreadable segment: "I cannot read
   * this" and "this is not part of the answer" were sharing one action, which
   * made both signals meaningless.
   */
  omitted?: boolean;
  /**
   * Read later from another page, or from a box drawn on one, because the teacher
   * pointed there (lib/pipeline/read-from-page.ts): the page it came from.
   */
  fromPage?: number;
  /**
   * Such a line the teacher has not kept yet. It is also `omitted` until she does,
   * so nothing is marked on a reading she has not looked at.
   */
  awaitingApproval?: boolean;
};

export type IllegibleFlag = {
  stepIndex: number;
  note: string;
  resolvedText?: string;
  /**
   * Where the unreadable part is, as the first reading placed it: the image it is
   * on (1 = the first page sent) and its centre as fractions of that image's width
   * and height. Used to take a closer second look (lib/pipeline/reread.ts).
   * Optional: transcripts made before the second look have none.
   */
  page?: number;
  x?: number;
  y?: number;
  /**
   * Set when a closer second look read the part the first reading could not:
   * `first` is the line as it stood, with its "[?]". The line now reads in full,
   * so it no longer waits for the teacher; it is shown as worth a glance.
   */
  reread?: { first: string };
};

export type TranscriptQuestion = {
  questionNumber: string;
  steps: TranscriptStep[];
  illegible: IllegibleFlag[];
  blank: boolean;
};

export type GradingQuestion = {
  questionNumber: string;
  proposedPoints: number;
  conservativePoints: number;
  finalPoints: number | null;
  evidence: string;
  followThrough: boolean;
  conservativeArgument: string | null;
};

export type ReportSections = {
  dataCorrelation: string | null;
  strengths: string[];
  areasForImprovement: string[];
  actionableSteps: string[];
  feedbackComment: string;
  /**
   * A longer, student-facing Toddle comment: a short intro plus easy-language
   * bullet summaries of strengths, things to work on, and next steps. Optional
   * for backward compatibility with reports generated before this field existed.
   */
  toddleReport?: string;
  /**
   * A prompt the student pastes into their maths Gemini gem, in their own voice, so it
   * drills them on their next steps with questions like the ones they got wrong. Shown
   * and copied at the end of the Toddle report (lib/report/gem-prompt.ts). Optional:
   * reports written before it existed have none.
   */
  gemPrompt?: string;
  /**
   * The one ATL skill this piece of work gave evidence for, against the school's
   * Self-Direction rubric. The feedback comment speaks to it in plain language
   * without naming it; this field is what makes it reportable afterwards.
   * Optional: reports written before ATL tracking existed do not have it.
   */
  atlFocus?: {
    cluster: string;
    level: string;
    /** What in this paper shows it — the teacher's audit trail, not the student's. */
    evidence: string;
  } | null;
  /**
   * What this paper showed about Self-Management, the school's through line: one
   * note per summative, for the teacher. Absent on older reports, and null when
   * atlFocus is itself about Self-Management (one observation, not two).
   */
  atlSelfManagement?: { level: string; evidence: string } | null;
  /** Each next step's kind, and the open step it repeats (lib/report/steps.ts). Absent on older reports. */
  stepMeta?: { text: string; kind: "maths" | "habits" | "explaining"; repeats?: string }[];
  /** The student's open next steps from earlier reports, checked against this paper. */
  stepChecks?: { key: string; status: "done" | "partly" | "not_yet" | "no_evidence"; note: string; text?: string }[];
};

export type NameMask = { page: number; x: number; y: number; w: number; h: number };

/** Per-row save feedback for the submission review page's "Save" buttons. */
export type SaveStatus = { kind: "success" } | { kind: "error"; message: string };

// ---------------------------------------------------------------------------
// Row types — mirror lib/db/schema.sql exactly. TEXT/JSON columns are typed
// as their parsed shape (queries.ts is responsible for JSON.parse/stringify).
// ---------------------------------------------------------------------------

// 11/12 are DP grades (Year 1 = 11, Year 2 = 12); 9/10 remain MYP.
export type Grade = 9 | 10 | 11 | 12;

export type Programme = "MYP" | "DP";

/** The course, in the teacher's own words: "AA HL", "Extended", "Financial Math". */
export type Course = string;

export type ClassRow = {
  id: number;
  name: string;
  grade: Grade;
  programme: Programme;
  dp_year: 1 | 2 | null; // NULL for MYP
  course: Course | null;
  /** A key from lib/profiles/subjects.ts; null = not set, and the class behaves as mathematics. */
  subject: string | null;
  /** "Ask AI for practice" prompt in reports: 'on', 'off', or null for the subject's default. */
  practice_prompt?: "on" | "off" | null;
  /** Diploma: the teacher's own marking rules; null = the starting text for the subject. */
  dp_rules?: string | null;
  created_at: string;
};

export type StudentRow = {
  id: number;
  class_id: number;
  name: string;
  pseudonym: string;
  /** Sits the modified variant of assessments that have one. */
  modified: boolean;
  created_at: string;
};

export type ExternalDataSource = "MAP" | "CAT4" | "PRIOR_GRADES" | "ATL";

export type ExternalDataRow = {
  id: number;
  student_id: number;
  source: ExternalDataSource;
  /** Which record this is within its source, e.g. "2025-26 S1"; NULL when a source holds one. */
  period: string | null;
  data: unknown; // parsed JSON — shape depends on source
  imported_at: string;
};

export type LearningTargetRow = {
  id: number;
  grade: Grade;
  name: string;
  /** Library code ("9.EM.3"); null for a target waiting for approval. */
  code: string | null;
  course: string | null;
  unit: string | null;
  /** 'library': on the fixed list. 'proposed': new wording waiting to be approved or merged. */
  status: "library" | "proposed";
  created_at: string;
};

export type Criterion = "A" | "B" | "C" | "D";

export type AssessmentStatus =
  | "setup"
  | "intake"
  | "transcribing"
  | "grading"
  | "review"
  | "done";

export type DpAssessmentType = "quiz" | "unit_test";

/**
 * MYP assessment types beyond the paper test. "fm_test": a formative test scored
 * as points out of a total with per-question feedback and no criterion level.
 * "project": a deliverable handed in as files (memo, spreadsheet, report), read
 * as it was typed and judged on the criteria's descriptors, with no questions,
 * no points and no answer key — every student's numbers are their own.
 */
export type FmAssessmentType = "fm_test" | "project";
export type AssessmentType = DpAssessmentType | FmAssessmentType;

/** Which students a question applies to; null = everyone. */
export type QuestionVariant = "standard" | "modified";

/** % -> grade 1..7. minPct is the inclusive floor of the band. */
export type GradeBoundary = { grade: number; minPct: number };

export type AssessmentRow = {
  id: number;
  title: string;
  /**
   * The class sitting this assessment. NULL on rows created before assessments
   * were class-scoped (and on any row whose class could not be inferred), which
   * callers treat as the old grade-wide behaviour.
   */
  class_id: number | null;
  grade: Grade;
  criteria: Criterion[]; // parsed JSON array; [] for DP
  date: string | null;
  name_masks: NameMask[]; // parsed JSON array (page 1 + optional later pages)
  name_mask: NameMask | null; // convenience: the page-1 mask (or first), derived from name_masks
  status: string;
  programme: Programme;
  assessment_type: AssessmentType | null; // NULL for MYP paper tests
  boundaries: GradeBoundary[] | null; // parsed JSON, NULL for MYP
  paper_file: string | null;
  markscheme_file: string | null;
  cover_targets: string[] | null; // parsed JSON
  /** The teacher has said these papers carry no student names: no mask is required. */
  no_name_mask: boolean;
  /**
   * Criterion A is judged against its descriptors, like the other criteria, instead
   * of being worked out from points and level thresholds. Unset = from points.
   */
  a_by_descriptors?: boolean;
  /** The teacher's own instructions for this assessment's reports; null = none. */
  report_instructions: string | null;
  /** 'add': after the standard rules. 'replace': instead of them. */
  report_instructions_mode: "add" | "replace";
  /**
   * The unit of work this task belongs to, set by the teacher; null = not set,
   * in which case lib/assessment/unit.ts reads it from the class plan by date.
   */
  unit: string | null;
  created_at: string;
};

export type LevelBand = "1-2" | "3-4" | "5-6" | "7-8";

// ---------------------------------------------------------------------------
// IBDP markscheme shapes (parsed from the official markscheme, JSON columns)
// ---------------------------------------------------------------------------

export interface DpSchemeMark {
  id: string; // stable, e.g. 'a-1'
  code: string; // 'M1' | '(M1)' | 'A1' | 'A2' | 'R1' | 'A1ft' ...
  implied: boolean; // was in parentheses
  ft: boolean;
  value: number; // marks this is worth (A2 = 2)
  descriptor: string; // what the mark is awarded for
  alt?: string; // group id for METHOD 2 / OR (mutually exclusive branches)
}

export interface DpSubpart {
  label: string; // 'a', 'b.i', '' if no sub-parts
  maxMarks: number; // from [N marks]
  scheme: string; // verbatim markscheme text for the part (answers, METHOD/EITHER..OR)
  marks: DpSchemeMark[];
  notes: string[]; // Note boxes (binding)
}

export interface DpQuestionScheme {
  subparts: DpSubpart[];
  totalMarks: number;
}

export interface DpMarkAward {
  markId: string;
  code: string;
  awarded: boolean;
  conservativeAwarded: boolean;
  finalAwarded?: boolean; // teacher override from review
  evidence: string;
  note?: string;
}

export interface DpGradingSubpart {
  label: string;
  awards: DpMarkAward[];
  flags: string[];
  /**
   * The teacher's total for this part, taken from their marks sheet. It stands in
   * for the awards in every final total, which stay on record for reference;
   * toggling an award clears it, so the part goes back to being itemised.
   */
  teacherPoints?: number;
}

export interface DpGradingQuestion {
  subparts: DpGradingSubpart[];
  totalAwarded: number;
  /** The teacher's total for the whole question, from their marks sheet — as above. */
  teacherPoints?: number;
}

export type QuestionRow = {
  id: number;
  assessment_id: number;
  number: string;
  max_points: number;
  level_band: LevelBand | null; // NULL for DP
  learning_target_id: number | null;
  dp_scheme: DpQuestionScheme | null; // parsed JSON, NULL for MYP
  variant: QuestionVariant | null;
  created_at: string;
};

export type LevelThresholdRow = {
  id: number;
  assessment_id: number;
  level: number; // 1..8
  min_points: number;
  created_at: string;
};

export type WorkedSolutionRow = {
  id: number;
  assessment_id: number;
  question_id: number | null; // null = whole-assessment notes
  content: string;
  created_at: string;
};

export type RubricRow = {
  id: number;
  assessment_id: number;
  criterion: string; // 'B' | 'C' | 'D'
  content: string;
  created_at: string;
};

/**
 * What a task document is to the grader. The kind decides how it is read: a
 * template's headings are not the student's writing, an exemplar shows a
 * standard rather than the one route to it, and so on (see task-documents.ts).
 */
export type TaskDocumentKind = "task" | "template" | "rubric" | "exemplar" | "solution" | "other";

export type TaskDocumentRow = {
  id: number;
  assessment_id: number;
  kind: TaskDocumentKind;
  original_name: string;
  file_path: string | null;
  text: string;
  used_vision: boolean;
  created_at: string;
};

/** One requirement of one band of a criterion's rubric, as printed on the task. */
export type RubricDescriptorRow = {
  id: number;
  assessment_id: number;
  criterion: string; // 'B' | 'C' | 'D'
  band: LevelBand;
  strand: string | null;
  position: number;
  text: string;
  student_text: string | null;
  created_at: string;
};

/**
 * Whether one student met one descriptor. met_proposed is NULL when the AI did
 * not judge it — not the same as "not met". met_final is the teacher's override.
 */
export type DescriptorCheckRow = {
  id: number;
  submission_id: number;
  descriptor_id: number;
  met_proposed: number | null;
  met_final: number | null;
  evidence: string;
  text_at_check: string;
  created_at: string;
};

/** The upload receipt for a class's year plan. */
export type ClassPlanRow = {
  class_id: number;
  file_name: string;
  start_year: number;
  uploaded_at: string;
};

/** One row of a class's daily plan. */
export type ClassPlanEntryRow = {
  id: number;
  class_id: number;
  date: string;
  end_date: string | null;
  kind: "lesson" | "break";
  lesson_no: string | null;
  unit: string | null;
  topic: string;
  resources: string | null;
  note: string | null;
  criteria: Criterion[]; // parsed JSON
  created_at: string;
};

export type SubmissionStatus =
  | "uploaded"
  | "assigned"
  | "transcribed"
  | "graded"
  | "reviewed"
  | "absent";

export type SubmissionRow = {
  id: number;
  assessment_id: number;
  student_id: number | null;
  pdf_path: string | null;
  page_count: number | null;
  scratch_pages: number[] | null; // parsed JSON
  status: SubmissionStatus;
  warnings: string[] | null; // parsed JSON
  created_at: string;
};

export type TranscriptRow = {
  id: number;
  submission_id: number;
  question_id: number;
  content: TranscriptQuestion; // parsed JSON
  created_at: string;
};

export type SheetMarkRow = {
  id: number;
  submission_id: number;
  question_id: number;
  /** The markscheme part a DP sheet marked ("a", "b.ii"); '' for the whole question. */
  part: string;
  points: number;
  from_blank: boolean;
  /** The app's mark when the sheet was uploaded; null on rows from before this was recorded. */
  app_points: number | null;
  /** The teacher's choice: their mark, the app's, or null while still waiting. */
  resolution: "mine" | "app" | null;
  created_at: string;
};

/** What an upload found, beyond the differences themselves. */
export type MarksUploadSummary = {
  /** The workbook sheet the marks were read from (absent on sheets uploaded before it was recorded). */
  sheetName?: string;
  /** The workbook's other sheets with question columns, which the teacher can read instead. */
  otherSheets?: string[];
  unchanged: number;
  unmatchedNames: string[];
  unmatchedLabels: string[];
  missingFromSheet: string[];
  withoutSubmission: string[];
  /** "Student Q4 (5/3)" — marks above the question maximum, which are not kept. */
  overMax: string[];
  /** Sheet marks for questions the app hasn't marked yet, which are not kept. */
  unmarked: number;
  /** Headed columns that were not read as questions (subtotals, or headings the app can't parse). */
  ignoredColumns?: string[];
  /** Question columns read as subtotals, because the sheet also marks that question's parts. */
  subtotalColumns?: string[];
  /**
   * Whole-question columns ("Q11") for a question the app marks in parts (11a, 11b),
   * compared with the parts' total.
   */
  combinedColumns?: { label: string; parts: string[] }[];
  /** Papers where such a column and the parts' total differ, as found at upload. */
  combinedDifferences?: CombinedDifference[];
};

/**
 * A sheet column for a whole question that disagrees with the total of the parts
 * the app marks it in. It cannot be applied — the sheet does not say which part
 * the difference is in — so the teacher fixes the parts on the review page, and the
 * paper is not settled by the sheet while the totals differ.
 */
export type CombinedDifference = {
  submissionId: number;
  studentName: string;
  label: string;
  questionIds: number[];
  parts: string[];
  incoming: number;
  /** The app's total of the parts. */
  current: number;
};

export type MarksSheetRow = {
  id: number;
  assessment_id: number;
  file_name: string;
  summary: MarksUploadSummary; // parsed JSON
  uploaded_at: string;
};

/**
 * A mark on the teacher's uploaded sheet that differed from the app's.
 *
 * - waiting: still differs and the teacher hasn't chosen — flagged on the review page
 * - mine:    the app now has the teacher's mark
 * - app:     the teacher checked it and kept the app's mark
 * - edited:  the teacher's mark was taken, then changed by hand on the review page
 */
export type SheetDifferenceStatus = "waiting" | "mine" | "app" | "edited";

export type SheetDifference = {
  status: SheetDifferenceStatus;
  /** The app's mark when the sheet was uploaded (null on older rows). */
  appAtUpload: number | null;
  submissionId: number;
  studentName: string;
  questionId: number;
  questionNumber: string;
  /** The DP markscheme part the sheet marked ("a", "b.ii"); '' for the whole question. */
  part: string;
  maxPoints: number;
  /** What the app has now (teacher override if set, else the AI's mark); null when unmarked. */
  current: number | null;
  /** What the teacher's sheet says. */
  sheet: number;
  fromBlank: boolean;
};

export type GradingRow = {
  id: number;
  submission_id: number;
  question_id: number;
  content: GradingQuestion; // parsed JSON
  created_at: string;
};

export type CriterionLevelRow = {
  id: number;
  submission_id: number;
  criterion: string;
  level_proposed: number;
  level_conservative: number;
  level_final: number | null;
  evidence: string;
  created_at: string;
};

export type ReportStatus = "draft" | "approved";

export type ReportRow = {
  id: number;
  submission_id: number;
  sections: ReportSections; // parsed JSON
  status: ReportStatus;
  created_at: string;
};

export type StyleExampleKind = "comment" | "report";

export type StyleExampleRow = {
  id: number;
  kind: StyleExampleKind;
  content: string;
  created_at: string;
};

export type AiRequestRow = {
  id: number;
  purpose: string;
  prompt_file: string;
  response_file: string | null;
  created_at: string;
};

// ---------------------------------------------------------------------------
// IBDP: per-submission grade result
// ---------------------------------------------------------------------------

export type DpResultRow = {
  id: number;
  submission_id: number;
  total_marks: number;
  max_marks: number;
  pct: number;
  grade: number;
  grade_final: number | null; // teacher override from review
  created_at: string;
};

// ---------------------------------------------------------------------------
// IA (Mathematical Exploration)
// ---------------------------------------------------------------------------

export type IaMilestone =
  | "topic_proposed"
  | "topic_approved"
  | "draft_submitted"
  | "feedback_given"
  | "final_submitted"
  | "marked";

export const IA_MILESTONES: IaMilestone[] = [
  "topic_proposed",
  "topic_approved",
  "draft_submitted",
  "feedback_given",
  "final_submitted",
  "marked",
];

export const IA_CRITERIA = [
  { key: "A", name: "Presentation", max: 4 },
  { key: "B", name: "Mathematical Communication", max: 4 },
  { key: "C", name: "Personal Engagement", max: 3 },
  { key: "D", name: "Reflection", max: 3 },
  { key: "E", name: "Use of Mathematics", max: 6 },
] as const;

export type IaCriterionKey = "A" | "B" | "C" | "D" | "E";
export interface IaEvidence {
  quote: string;
  location: string;
  why?: string; // what this quote shows for the criterion, in the rubric's terms (no level numbers)
  kind?: "strength" | "issue"; // an issue is something the author should fix; only issues are highlighted on the student copy
  removed?: boolean; // the teacher took this highlight off: it is left out of the view, the PDFs and the student feedback
  own?: boolean; // on a final: the teacher added this evidence herself
  page?: number; // on a final: a box the teacher drew, its page (1-based)
  box?: [number, number, number, number]; // that box: left, top, right, bottom, as fractions of the page
}

/**
 * A highlight the teacher made herself, with her comment. It points at words in the
 * draft (found on the page the same way as the AI's quotes) or at a box she drew on a
 * page, for a picture, a graph or a table that has no words to quote.
 */
export interface IaOwnHighlight {
  id: string;
  kind: "strength" | "issue"; // an issue is also highlighted on the student copy
  comment: string;
  quote?: string; // words from the draft
  location?: string; // "p. 4", when known
  page?: number; // a drawn box: its page (1-based)
  box?: [number, number, number, number]; // a drawn box: left, top, right, bottom, as fractions of the page
}

export interface IaCriterionMark {
  criterion: IaCriterionKey;
  proposed: number;
  final?: number;
  evidence: IaEvidence[];
  justification: string;
}

/**
 * Teacher-facing authenticity signal on the FINAL submission. This is NEVER an
 * accusation and never a plagiarism/AI verdict — it only points at internal
 * inconsistencies (voice, register, sophistication) worth a second look before
 * the teacher signs the IB authenticity confirmation.
 */
export interface IaAuthenticity {
  level: "ok" | "look"; // 'look' = one or more sections worth checking
  notes: string[]; // what to look at and why, pseudonymized
}

/** One thing the draft feedback asked for, and what the final shows was done about it. For the teacher only. */
export interface IaFollowUpPoint {
  criterion: string; // a criterion key, or "M" for a point from the math check
  point: string; // what the draft feedback said
  status: "fixed" | "partly" | "not_fixed" | "unclear";
  where?: string; // where in the final the change is (or should have been)
  note: string; // one sentence on what changed
}

/**
 * What became of the draft feedback in the final: a tool for the teacher to decide
 * whether each level given on the draft stands or has changed. Never shown to the
 * student and never part of what goes to the moderator.
 */
export interface IaFollowUp {
  points: IaFollowUpPoint[];
  criteria: { criterion: string; draftLevel: number; verdict: "same" | "higher" | "lower"; why: string }[];
  madeAt: string; // ISO time
}

export interface IaFinalMarks {
  criteria: IaCriterionMark[];
  total: number;
  toddleComment?: string; // short, student-facing comment ready for Toddle
  authenticity?: IaAuthenticity;
  /** The mathematics rechecked on the final (the finals process; absent on marks made before it). */
  mathCheck?: IaMathCheck;
  mathCheckError?: string; // the recheck failed; the marks were made without it
  /** What became of the draft feedback. Teacher only. */
  followUp?: IaFollowUp;
  followUpError?: string; // the follow-up failed; the marks were made without it
  generatedAt?: string; // ISO time the marks were made
}

/** Whether a rubric checklist statement is true of the draft (negative statements included). */
export type IaChecklistStatus = "evident" | "partly" | "not_evident";

/** One rubric checklist item (see lib/ia/rubric-items.ts) as judged on a draft. */
export interface IaChecklistMark {
  id: string; // e.g. "A2.3" — criterion, band, position in that band
  status?: IaChecklistStatus; // the AI's judgement; absent = not evident
  quote?: string; // verbatim from the draft, when there is something to quote
  location?: string;
  why?: string; // the AI's one-sentence reason the item is (partly) true of the draft
  teacherStatus?: IaChecklistStatus; // the teacher's override
  comment?: string; // the teacher's comment on this item
}

export interface IaDraftCriterionFeedback {
  criterion: IaCriterionKey;
  level: number; // 0..max — the level currently evidenced in the draft
  evidence: IaEvidence[]; // quotes from the draft supporting that level
  strengths: string[];
  gaps: string[]; // what is missing to reach the next band up
  suggestions: string[]; // concrete fixes to get there
  checklist?: IaChecklistMark[]; // only items the AI or the teacher touched
  teacherComment?: string; // the teacher's own comment on this criterion
  ownHighlights?: IaOwnHighlight[]; // highlights the teacher made on the draft, with her comments
  studentFeedback?: string; // detailed student-facing feedback for this criterion: level, why, what to fix and where (written after review)
}

/** One problem the math check found in the draft. */
export interface IaMathFinding {
  quote: string; // verbatim from the draft, where the problem is
  location: string; // page or section
  kind: "calculation" | "method" | "notation" | "reasoning" | "accuracy" | "other";
  severity: "major" | "minor";
  teacherNote: string; // what is wrong and what the correct result is — for the teacher only
  studentNote: string; // points at the problem WITHOUT correcting it — may reach the student
  dismissed?: boolean; // the teacher judged it not a problem; left out of the student copy
}

export interface IaMathCheck {
  findings: IaMathFinding[];
  checkedSummary: string; // one or two sentences for the teacher
  checked?: { location: string; what: string }[]; // each thing verified and found correct
  uncheckable: string[]; // what could not be verified and why (e.g. raw data not given)
  usedPageImages: boolean; // false when only the text could be checked (Word file, scanned or too long)
  textOnlyReason?: "word" | "scan" | "too-long" | "no-file"; // why the pages could not be used
  documentId?: number; // the uploaded draft this check was run on
  checkedAt?: string; // ISO time the check finished
}

export interface IaDraftFeedback {
  criteria: IaDraftCriterionFeedback[];
  summary: string;
  toddleComment?: string; // short, student-facing comment ready for Toddle
  mathCheck?: IaMathCheck;
  mathCheckError?: string; // the math check failed; the rest of the feedback still stands
  generatedAt?: string; // ISO time the criteria were generated
  mathCheckedAtGeneration?: string | null; // checkedAt of the math check the criteria were written with; null = none
  studentFeedbackAt?: string; // ISO time the per-criterion student feedback was last written by the AI
  /** The comments on the student's copy in the student's wording, those that repeat one point folded into one group. */
  studentMerges?: IaStudentMerge[];
  studentMergesAt?: string; // ISO time the comments were last rewritten for the student
}

/** One comment on the student's copy as the student reads it: one of the tool's comments reworded, or several that repeat one point (lib/ia/merge-comments.ts). */
export interface IaStudentMerge {
  /** The comments it stands for: the target id of each, and a hash of its text when the group was made. */
  members: { id: string; hash: string }[];
  /** The one comment printed in their place. */
  comment: string;
}

export type IaDeadlineRow = {
  id: number;
  class_id: number;
  milestone: IaMilestone;
  due_date: string;
};

export type IaExplorationRow = {
  id: number;
  student_id: number;
  topic: string | null;
  teacher_marking: string | null; // the teacher's own levels, reasons and instructions for this draft
  calibration_review: string | null; // JSON IaCalibrationReview — the last comparison with the tool's feedback
  created_at: string;
};

/** The comparison of the teacher's own marking of a draft with the tool's feedback. */
export interface IaCalibrationReview {
  comparedAt: string; // ISO
  feedbackGeneratedAt?: string | null; // generatedAt of the feedback it was compared with
  criteria: {
    criterion: IaCriterionKey;
    teacherLevel: number | null; // null when the teacher's notes give no level
    toolLevel: number;
    verdict: "agree" | "tool-higher" | "tool-lower" | "unclear";
    teacherReasons: string; // the teacher's reasons, as read from her notes
    toolReasons: string; // what the tool based its level on
    differences: string[]; // where the two readings diverge — what the tool missed, over-credited or contradicted
  }[];
  rootCauses: string[]; // the patterns behind the differences
  proposedNotes: { criterion: IaNoteScope; note: string; rationale: string; applied?: boolean }[];
}
export type IaNoteScope = "General" | IaCriterionKey;

export type IaProgressRow = {
  id: number;
  exploration_id: number;
  milestone: IaMilestone;
  completed_at: string;
};

export type IaDocumentKind = "draft" | "final";

export type IaDocumentRow = {
  id: number;
  exploration_id: number;
  kind: IaDocumentKind;
  file_path: string | null;
  text: string | null; // pseudonymized extracted text
  original_name: string | null;
  uploaded_at: string;
};

export type IaOutputKind = "draft_feedback" | "final_marks";
export type IaOutputStatus = "draft" | "approved";

export type IaOutputRow = {
  id: number;
  exploration_id: number;
  kind: IaOutputKind;
  content: IaDraftFeedback | IaFinalMarks; // parsed JSON
  status: IaOutputStatus;
  created_at: string;
};

export type MarkingInstructionScope = "standing" | "assessment";
export interface MarkingInstructionRow {
  id: number;
  scope: MarkingInstructionScope;
  programme: Programme | null; // standing only; null = every programme
  assessment_id: number | null; // set when scope = 'assessment'
  text: string;
  created_at: string;
}


// ---------------------------------------------------------------------------
// Projects — a deliverable read file by file (lib/project/)
// ---------------------------------------------------------------------------

/** One part of one file of a project: a page of a PDF, a paragraph run of a Word file, a sheet. */
export type ProjectSection = {
  /** How the grader cites it: "page 4", "¶ 12-18", "sheet Cashflow". */
  label: string;
  text: string;
  /** What the figures on this page show, described by the reader; typed PDFs only. */
  figures?: string[];
  /** The page carries nothing of the student's (a blank page, a strip of a chart cut by the export). */
  fragment?: boolean;
  /** PDF page number within the whole submission, for the page viewer. */
  page?: number;
};

export type ProjectComponent = {
  /** 1-based, in upload order. The grader sees "Document 2", never the file name. */
  index: number;
  kind: "pdf" | "docx" | "sheet" | "html" | "image";
  /** The teacher's label: the original file name (never sent to the AI). */
  fileName: string;
  sections: ProjectSection[];
};

/** Everything the student handed in, as the grader reads it. */
export type ProjectReading = {
  components: ProjectComponent[];
  /** What the reader could not do: pages withheld for a name, figures not described. */
  notes: string[];
};

/** One thing the spreadsheet audit found. */
export type SpreadsheetAuditItem = {
  sheet: string;
  cell: string;
  kind: "hard-coded" | "differs-from-key" | "error";
  detail: string;
};

export type SpreadsheetAudit = {
  /** Per sheet: how much of it is live. */
  sheets: { name: string; formulaCells: number; constantCells: number }[];
  items: SpreadsheetAuditItem[];
  /** Numbers quoted in the written documents that no spreadsheet cell shows. */
  untracedNumbers: string[];
  /** What the audit could and could not do (no .xlsx, no Teacher Key tab...). */
  notes: string[];
};

/** One slip the Criterion A reader found in the mathematics, from the student's own inputs. */
export type ProjectMathFinding = {
  /** Where: "Document 2, page 3" or "Document 1, sheet Savings, cell E14". */
  where: string;
  /** What is wrong and what the student's own inputs give instead. */
  issue: string;
  severity: "major" | "minor";
};

export type ProjectChecks = {
  audit: SpreadsheetAudit | null;
  mathFindings: ProjectMathFinding[];
  /** The reader's one-paragraph view of the mathematics as a whole. */
  mathSummary: string | null;
};

export type ProjectWorkRow = {
  id: number;
  submission_id: number;
  reading: ProjectReading;
  checks: ProjectChecks | null;
  created_at: string;
};

// ---------------------------------------------------------------------------
// Clients — the fictional client (persona) a student works with all year
// ---------------------------------------------------------------------------

/** One persona from the course's persona library, with the choices students customise it with. */
export type Persona = {
  name: string;
  age: string | null;
  income: string | null;
  /** The fixed facts and values in a line or two: savings, debts, housing, goal. */
  facts: string;
  careers: string[];
  cities: string[];
  complications: string[];
};

export type ClassPersonasRow = {
  class_id: number;
  source_name: string;
  personas: Persona[];
  updated_at: string;
};

/** A student's client: which persona, and how they customised it. */
export type StudentClientRow = {
  student_id: number;
  persona: string | null;
  career: string | null;
  city: string | null;
  complication: string | null;
  /** Anything else the student settled (a goal, a figure they changed). */
  notes: string | null;
  /** "found": read from the student's work, not yet confirmed. "teacher": set or confirmed by her. */
  source: "found" | "teacher";
  /** Where it was found ("Document 2, page 3"), for a found one. */
  evidence: string | null;
  updated_at: string;
};
