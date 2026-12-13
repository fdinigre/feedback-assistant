"use client";

import { useRouter } from "next/navigation";
import { createContext, useContext, useEffect, useRef, useState } from "react";
import {
  IA_CRITERIA,
  type IaCalibrationReview,
  type IaCriterionMark,
  type IaDocumentRow,
  type IaDraftCriterionFeedback,
  type IaDraftFeedback,
  type IaEvidence,
  type IaFinalMarks,
  type IaOutputRow,
  type IaOwnHighlight,
} from "@/lib/types";
import { injectNameDraftFeedback, injectNameFinalMarks } from "@/lib/ia/render";
import { CalibrationPanel } from "./CalibrationPanel";
import type { RubricCriterion } from "@/lib/ia/rubric-items";
import { ChecklistPanel } from "./ChecklistPanel";
import { MathCheckPanel } from "./MathCheckPanel";
import { FinalFollowUp, FinalMathRecheck } from "./FinalPanels";
import { DraftViewer, LocateButton, LocateContext, scrollToHighlight, scrollToNote } from "./DraftViewer";
import { evidenceId, feedbackTargets, noteDomId, ownId, finalTargets } from "@/lib/ia/feedback-targets";
import { feedbackMathState, MATH_STATE_TEXT } from "@/lib/ia/feedback-state";
import type { LocatedTarget } from "@/lib/ia/draft-view";

const STAGE_LABEL: Record<string, string> = {
  math: "Checking the mathematics…",
  criteria: "Judging the five criteria…",
  summary: "Writing the cover note…",
  student: "Writing the student feedback…",
};

type IaCriterionDef = { key: string; name: string; max: number };

/** The class's IA criteria and total; the maths exploration's unless the page says otherwise. */
const FINAL_STAGE_WORDS: Record<string, string> = {
  math: "Rechecking the mathematics…",
  followup: "Looking for what was done about the draft feedback…",
  marks: "Marking against the rubric…",
};

const IaSchemeContext = createContext<{ criteria: IaCriterionDef[]; total: number }>({
  criteria: IA_CRITERIA.map((c) => ({ key: c.key, name: c.name, max: c.max })),
  total: 20,
});

function schemeHelpers(scheme: { criteria: IaCriterionDef[]; total: number }) {
  return {
    total: scheme.total,
    maxOf: (k: string) => scheme.criteria.find((c) => c.key === k)?.max ?? 0,
    nameOf: (k: string) => scheme.criteria.find((c) => c.key === k)?.name ?? "",
  };
}

function useIaScheme() {
  return schemeHelpers(useContext(IaSchemeContext));
}

/** ia_documents / ia_outputs are ordered newest-first — the first match of a kind is the latest. */
function latestByKind<T extends { kind: string }>(rows: T[], kind: string): T | null {
  return rows.find((r) => r.kind === kind) ?? null;
}

/** Band colour: green above half the criterion's points, orange at half or below. */
function band(level: number, max: number): { border: string; badge: string; label: string } {
  if (max > 0 && level > max / 2)
    return { border: "border-l-emerald-500", badge: "bg-emerald-100 text-emerald-800", label: "above half" };
  return { border: "border-l-orange-500", badge: "bg-orange-100 text-orange-800", label: "half or below" };
}

function wordCount(text: string | null | undefined): number {
  if (!text) return 0;
  return text.trim().split(/\s+/).filter(Boolean).length;
}

/** The written feedback as one text: each criterion with its level, then the overall comment. */
function studentFeedbackText(fb: IaDraftFeedback, criteria: IaCriterionDef[]): string {
  const parts = fb.criteria
    .filter((c) => c.studentFeedback?.trim())
    .map((c) => {
      const def = criteria.find((x) => x.key === c.criterion);
      return `${c.criterion} · ${def?.name ?? ""} — ${c.level}/${def?.max ?? ""}\n${c.studentFeedback?.trim()}`;
    });
  if (fb.toddleComment?.trim()) parts.push(`Overall\n${fb.toddleComment.trim()}`);
  return parts.join("\n\n");
}

function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* clipboard unavailable — no-op */
        }
      }}
      className="rounded-md border border-slate-300 px-2 py-1 text-xs font-medium hover:bg-slate-100"
    >
      {copied ? "Copied ✓" : label}
    </button>
  );
}

function LengthNote({ label, count, mathematics = true }: { label: string; count: number; mathematics?: boolean }) {
  if (count === 0) return null;
  let note = "";
  // The page counts are the maths exploration's guidance; another subject's length is shown as it is.
  if (!mathematics) note = "";
  else if (count < 1200) note = " — on the short side; IB recommends roughly 12–20 pages.";
  else if (count > 3600) note = " — quite long; IB recommends roughly 12–20 pages, so check for padding.";
  return (
    <p className="text-xs text-slate-500">
      {label}: ~{count.toLocaleString()} words{note}
    </p>
  );
}

export function UploadAndOutputsClient({
  explorationId,
  studentName,
  pseudonym,
  documents,
  outputs,
  rubric,
  draftView,
  finalView,
  itemMeanings,
  teacherMarking,
  calibrationReview,
  criteria = IA_CRITERIA.map((c) => ({ key: c.key, name: c.name, max: c.max })),
  total: iaTotal = 20,
  mathematics = true,
}: {
  explorationId: number;
  studentName: string;
  pseudonym: string;
  documents: IaDocumentRow[];
  outputs: IaOutputRow[];
  /** The annotated rubric split into checklist items (lib/ia/rubric-items.ts). */
  rubric: RubricCriterion[];
  /** The latest draft as page images with each feedback quote located on them; null for a Word draft. */
  draftView: { documentId: number; pageCount: number; located: Record<string, LocatedTarget> } | null;
  /** The latest final's pages, with the evidence for each mark located on them. */
  finalView: { documentId: number; pageCount: number; located: Record<string, LocatedTarget> } | null;
  /** What checklist items mean to the teacher, by id. */
  itemMeanings: Record<string, string>;
  /** The teacher's own marking of this draft (read by the generator), and the last comparison with the tool. */
  teacherMarking: string;
  calibrationReview: IaCalibrationReview | null;
  /** The class's IA criteria and total; the maths exploration's when left out. */
  criteria?: IaCriterionDef[];
  total?: number;
  /** False for another subject's IA: no math check, no comparison with the maths calibration notes. */
  mathematics?: boolean;
}) {
  const { maxOf, nameOf } = schemeHelpers({ criteria, total: iaTotal });
  const router = useRouter();
  const draftDoc = latestByKind(documents, "draft");
  const finalDoc = latestByKind(documents, "final");
  const draftFeedbackRow = latestByKind(outputs, "draft_feedback");
  const finalMarksRow = latestByKind(outputs, "final_marks");

  const [uploadingKind, setUploadingKind] = useState<"draft" | "final" | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<IaDraftFeedback | null>(
    draftFeedbackRow
      ? injectNameDraftFeedback(draftFeedbackRow.content as IaDraftFeedback, studentName, pseudonym)
      : null
  );
  const [feedbackOutputId, setFeedbackOutputId] = useState<number | null>(draftFeedbackRow?.id ?? null);
  const [feedbackStatus, setFeedbackStatus] = useState<string | null>(draftFeedbackRow?.status ?? null);
  const [generatingFeedback, setGeneratingFeedback] = useState(false);
  const [savingFeedback, setSavingFeedback] = useState(false);
  const [approvingFeedback, setApprovingFeedback] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const [marks, setMarks] = useState<IaFinalMarks | null>(
    finalMarksRow
      ? injectNameFinalMarks(finalMarksRow.content as IaFinalMarks, studentName, pseudonym)
      : null
  );
  const [marksOutputId, setMarksOutputId] = useState<number | null>(finalMarksRow?.id ?? null);
  const [marksStatus, setMarksStatus] = useState<string | null>(finalMarksRow?.status ?? null);
  const [generatingMarks, setGeneratingMarks] = useState(false);
  const [savingMarks, setSavingMarks] = useState(false);
  const [approvingMarks, setApprovingMarks] = useState(false);
  const [marksError, setMarksError] = useState<string | null>(null);

  async function uploadFile(kind: "draft" | "final", file: File) {
    setUploadingKind(kind);
    setUploadError(null);
    try {
      const fd = new FormData();
      fd.set("explorationId", String(explorationId));
      fd.set("kind", kind);
      fd.set("file", file);
      const res = await fetch("/api/ia/upload", { method: "POST", body: fd });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setUploadError((json && json.error) ?? `Upload failed (${res.status}).`);
        return;
      }
      router.refresh();
    } catch {
      setUploadError("Network error — could not reach the server.");
    } finally {
      setUploadingKind(null);
    }
  }

  const [runningMath, setRunningMath] = useState(false);
  const [tidying, setTidying] = useState(false);
  const [tidyNote, setTidyNote] = useState<string | null>(null);
  const [writingStudent, setWritingStudent] = useState(false);
  // The student feedback was rewritten on approved feedback: it is a draft again until approved.
  const [reapprove, setReapprove] = useState(false);
  const [runningAll, setRunningAll] = useState(false);
  const [markingText, setMarkingText] = useState(teacherMarking);
  const [runNotes, setRunNotes] = useState<string[]>([]);
  const [reviewFromRun, setReviewFromRun] = useState<IaCalibrationReview | null | undefined>(undefined);
  const [saveError, setSaveError] = useState<string | null>(null);
  // What the server holds, as last saved or generated; anything different on screen is unsaved.
  const lastSaved = useRef<string>(
    feedback && draftFeedbackRow ? JSON.stringify({ outputId: draftFeedbackRow.id, content: feedback }) : ""
  );
  const currentBody = feedback && feedbackOutputId != null ? JSON.stringify({ outputId: feedbackOutputId, content: feedback }) : "";
  const unsaved = !!currentBody && currentBody !== lastSaved.current;

  // Autosave: a moment after the last change.
  useEffect(() => {
    if (!unsaved || savingFeedback) return;
    const t = window.setTimeout(() => void saveFeedback(), 1200);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentBody, savingFeedback]);

  // Leaving with unsaved changes: the browser asks first; moving to another
  // student inside the app sends the save on its way as the page goes.
  const pending = useRef({ unsaved, currentBody });
  pending.current = { unsaved, currentBody };
  useEffect(() => {
    function onBeforeUnload(e: BeforeUnloadEvent) {
      if (pending.current.unsaved) e.preventDefault();
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      if (pending.current.unsaved && pending.current.currentBody) {
        navigator.sendBeacon(
          "/api/ia/draft-feedback/save",
          new Blob([pending.current.currentBody], { type: "application/json" })
        );
      }
    };
  }, []);
  const [activeId, setActiveId] = useState<string | null>(null);
  const mathState = feedbackMathState(feedback, draftFeedbackRow?.created_at, mathematics);
  const serverLocated = draftView && draftDoc && draftView.documentId === draftDoc.id ? draftView.located : {};
  // A box the teacher drew is placed as drawn; words are found on the page by the server.
  const viewLocated: Record<string, LocatedTarget> = {
    ...serverLocated,
    ...Object.fromEntries(
      feedbackTargets(feedback)
        .filter((t) => t.box)
        .map((t) => [t.id, { page: t.box!.page, boxes: [t.box!.box], exact: true }])
    ),
  };
  // After a highlight by words is saved, the page is drawn again so the server can place it.
  const relocateAfterSave = useRef(false);

  /** Takes a highlight off the draft, whichever kind it is. */
  function removeHighlight(id: string) {
    setFeedback((prev) => {
      if (!prev) return prev;
      let m = /^ev-(.+)-(\d+)$/.exec(id);
      if (m) {
        const [, key, i] = m;
        return {
          ...prev,
          criteria: prev.criteria.map((c) =>
            c.criterion === key ? { ...c, evidence: c.evidence.map((e, k) => (k === Number(i) ? { ...e, removed: true } : e)) } : c
          ),
        };
      }
      m = /^own-([^-]+)-(.+)$/.exec(id);
      if (m) {
        const [, key, hid] = m;
        return {
          ...prev,
          criteria: prev.criteria.map((c) =>
            c.criterion === key ? { ...c, ownHighlights: (c.ownHighlights ?? []).filter((h) => h.id !== hid) } : c
          ),
        };
      }
      m = /^ck-(.+)$/.exec(id);
      if (m) {
        const item = m[1];
        return {
          ...prev,
          criteria: prev.criteria.map((c) => ({
            ...c,
            checklist: c.checklist?.map((x) => (x.id === item ? { ...x, teacherStatus: "not_evident" as const } : x)),
          })),
        };
      }
      m = /^math-(\d+)$/.exec(id);
      if (m && prev.mathCheck) {
        const i = Number(m[1]);
        return {
          ...prev,
          mathCheck: { ...prev.mathCheck, findings: prev.mathCheck.findings.map((f, k) => (k === i ? { ...f, dismissed: true } : f)) },
        };
      }
      return prev;
    });
    setActiveId(null);
  }

  /** Files the teacher's own highlight under its criterion. */
  function addOwnHighlight(criterion: string, h: Omit<IaOwnHighlight, "id">) {
    const id = `${Date.now().toString(36)}${Math.floor(Math.random() * 1000).toString(36)}`;
    if (h.quote) relocateAfterSave.current = true;
    setFeedback((prev) =>
      prev
        ? {
            ...prev,
            criteria: prev.criteria.map((c) =>
              c.criterion === criterion ? { ...c, ownHighlights: [...(c.ownHighlights ?? []), { ...h, id }] } : c
            ),
          }
        : prev
    );
  }
  const hasCriteria = !!feedback && feedback.criteria.length > 0;
  const mathIsForThisDraft = !!feedback?.mathCheck && !!draftDoc && feedback.mathCheck.documentId === draftDoc.id;

  // Runs only the math check (a few minutes); "Generate draft feedback" then reuses it.
  async function runMathCheckOnly() {
    setRunningMath(true);
    setFeedbackError(null);
    try {
      const res = await fetch("/api/ia/math-check", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ explorationId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setFeedbackError(`Math check failed: ${(json && json.error) ?? `error ${res.status}`}`);
        return;
      }
      const output = json.output as IaOutputRow;
      const fresh = injectNameDraftFeedback(output.content as IaDraftFeedback, studentName, pseudonym);
      lastSaved.current = JSON.stringify({ outputId: output.id, content: fresh });
      setFeedback(fresh);
      setFeedbackOutputId(output.id);
      setFeedbackStatus(output.status);
      router.refresh(); // re-locates the new findings on the draft
    } catch {
      setFeedbackError("Network error — could not reach the server.");
    } finally {
      setRunningMath(false);
    }
  }

  async function generateFeedback() {
    setGeneratingFeedback(true);
    setFeedbackError(null);
    try {
      const res = await fetch("/api/ia/draft-feedback/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ explorationId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setFeedbackError((json && json.error) ?? `Failed to generate feedback (${res.status}).`);
        return;
      }
      const output = json.output as IaOutputRow;
      const fresh = injectNameDraftFeedback(output.content as IaDraftFeedback, studentName, pseudonym);
      lastSaved.current = JSON.stringify({ outputId: output.id, content: fresh });
      setFeedback(fresh);
      setFeedbackOutputId(output.id);
      setFeedbackStatus(output.status);
      router.refresh(); // a topic read from the paper shows up in the Topic box
    } catch {
      setFeedbackError("Network error — could not reach the server.");
    } finally {
      setGeneratingFeedback(false);
    }
  }

  // The whole round in one click: math check (reused when done on this draft) →
  // criteria → student feedback, plus the comparison when your marking is written.
  // It runs in the app, not in this request: the page polls for it, so closing the
  // page or losing the connection does not lose the work.
  const [runStage, setRunStage] = useState<string | null>(null);
  const pollTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function takeRunResult(run: { state: string; stage?: string; error?: string; result?: { output: IaOutputRow; review: IaCalibrationReview | null; notes: string[] } }) {
    if (run.state === "running") {
      setRunningAll(true);
      setRunStage(run.stage ?? null);
      pollTimer.current = setTimeout(pollRun, 5000);
      return;
    }
    setRunningAll(false);
    setRunStage(null);
    if (run.state === "error") {
      setFeedbackError(run.error ?? "The run failed.");
      return;
    }
    const r = run.result;
    if (!r) return;
    const fresh = injectNameDraftFeedback(r.output.content as IaDraftFeedback, studentName, pseudonym);
    lastSaved.current = JSON.stringify({ outputId: r.output.id, content: fresh });
    setFeedback(fresh);
    setFeedbackOutputId(r.output.id);
    setFeedbackStatus(r.output.status);
    setRunNotes(r.notes ?? []);
    if (r.review !== undefined) setReviewFromRun(r.review);
    router.refresh();
  }

  async function pollRun() {
    try {
      const res = await fetch(`/api/ia/draft-feedback/run-all?explorationId=${explorationId}`, { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        pollTimer.current = setTimeout(pollRun, 8000);
        return;
      }
      if (!json.run) {
        // Nothing going (or it finished and was handed over elsewhere): refresh from the server.
        setRunningAll(false);
        setRunStage(null);
        router.refresh();
        return;
      }
      takeRunResult(json.run);
    } catch {
      pollTimer.current = setTimeout(pollRun, 8000);
    }
  }

  async function runEverything() {
    if (!(await saveFeedback())) return;
    setRunningAll(true);
    setRunStage("math");
    setFeedbackError(null);
    setRunNotes([]);
    try {
      const res = await fetch("/api/ia/draft-feedback/run-all", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ explorationId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setRunningAll(false);
        setRunStage(null);
        setFeedbackError((json && json.error) ?? `Run failed (${res.status}).`);
        return;
      }
      takeRunResult(json.run);
    } catch {
      setRunningAll(false);
      setRunStage(null);
      setFeedbackError("Network error — could not reach the server.");
    }
  }

  // A run started earlier (this page was closed or reloaded meanwhile) is picked up again.
  useEffect(() => {
    void pollRun();
    return () => {
      if (pollTimer.current) clearTimeout(pollTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [explorationId]);

  // Writes the per-criterion student feedback from what is on screen (saved first,
  // so level overrides, checklist changes and comments are all in). Re-runnable.
  async function writeStudentFeedback() {
    if (!(await saveFeedback())) return;
    setWritingStudent(true);
    setFeedbackError(null);
    try {
      const res = await fetch("/api/ia/draft-feedback/student-feedback", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ explorationId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setFeedbackError(`Student feedback failed: ${(json && json.error) ?? `error ${res.status}`}`);
        return;
      }
      const output = json.output as IaOutputRow;
      const fresh = injectNameDraftFeedback(output.content as IaDraftFeedback, studentName, pseudonym);
      lastSaved.current = JSON.stringify({ outputId: output.id, content: fresh });
      if (feedbackStatus === "approved" && output.status !== "approved") setReapprove(true);
      setFeedback(fresh);
      setFeedbackOutputId(output.id);
      setFeedbackStatus(output.status);
    } catch {
      setFeedbackError("Network error — could not reach the server.");
    } finally {
      setWritingStudent(false);
    }
  }

  // Puts the margin comments in the student's words, repeats folded into one. Only the
  // comments on the student's copies change: levels, checklist, written feedback and
  // approval stay as they are. Saved first, so it works from what is on screen.
  async function tidyComments() {
    if (!(await saveFeedback())) return;
    setTidying(true);
    setTidyNote(null);
    setFeedbackError(null);
    try {
      const res = await fetch("/api/ia/draft-feedback/tidy-comments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ explorationId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setFeedbackError(`The comments could not be rewritten: ${(json && json.error) ?? `error ${res.status}`}`);
        return;
      }
      const output = json.output as IaOutputRow;
      const fresh = injectNameDraftFeedback(output.content as IaDraftFeedback, studentName, pseudonym);
      lastSaved.current = JSON.stringify({ outputId: output.id, content: fresh });
      setFeedback(fresh);
      setFeedbackOutputId(output.id);
      setTidyNote(
        `Comments rewritten for the student ✓ (${json.comments} comment${json.comments === 1 ? "" : "s"}${
          json.merged ? `, ${json.merged} that repeated folded together` : ""
        }). Download an annotated draft to read them.`
      );
    } catch {
      setFeedbackError("Network error — could not reach the server.");
    } finally {
      setTidying(false);
    }
  }

  // Saves what is on screen. Autosave calls it a moment after each change; Approve
  // and the downloads call it first. The screen is never replaced by the reply, so
  // typing during a save is not lost.
  async function saveFeedback(): Promise<boolean> {
    if (!feedback || feedbackOutputId == null) return true;
    const body = JSON.stringify({ outputId: feedbackOutputId, content: feedback });
    if (body === lastSaved.current) return true;
    setSavingFeedback(true);
    try {
      const res = await fetch("/api/ia/draft-feedback/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      });
      if (res.ok) {
        lastSaved.current = body;
        setSaveError(null);
        if (relocateAfterSave.current) {
          relocateAfterSave.current = false;
          router.refresh(); // finds the words of a new highlight on the page
        }
        return true;
      }
      setSaveError(`Not saved (error ${res.status}) — will try again on your next change.`);
      return false;
    } catch {
      setSaveError("Not saved — could not reach the app. Will try again on your next change.");
      return false;
    } finally {
      setSavingFeedback(false);
    }
  }

  // Saves first, so the PDF carries every edit on screen, then downloads.
  async function downloadPdf(version: "teacher" | "student" | "student-visible" | "student-feedback") {
    // The PDF is built from what is saved, so a failed save would hand out a stale copy.
    if (!(await saveFeedback())) {
      setFeedbackError("Your latest changes could not be saved, so the PDF was not downloaded — try again in a moment.");
      return;
    }
    const a = document.createElement("a");
    a.href = `/api/ia/draft-feedback/pdf?explorationId=${explorationId}&version=${version}`;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function approveFeedback() {
    if (feedbackOutputId == null) return;
    if (!(await saveFeedback())) return;
    setApprovingFeedback(true);
    try {
      const res = await fetch("/api/ia/draft-feedback/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ outputId: feedbackOutputId, explorationId }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok) {
        setFeedbackStatus(json.output.status);
        router.refresh();
      }
    } finally {
      setApprovingFeedback(false);
    }
  }

  // Marking a final takes minutes, so it runs in the app and this page polls for it:
  // closing the page or losing the connection does not lose the work.
  const [marksStage, setMarksStage] = useState<string | null>(null);
  const marksTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  function takeFinalRun(run: { state: string; stage?: string; error?: string; output?: IaOutputRow }) {
    if (run.state === "running") {
      setGeneratingMarks(true);
      setMarksStage(run.stage ?? null);
      marksTimer.current = setTimeout(pollFinalRun, 5000);
      return;
    }
    setGeneratingMarks(false);
    setMarksStage(null);
    if (run.state === "error") {
      setMarksError(run.error ?? "The marking failed.");
      return;
    }
    if (!run.output) return;
    setMarks(injectNameFinalMarks(run.output.content as IaFinalMarks, studentName, pseudonym));
    setMarksOutputId(run.output.id);
    setMarksStatus(run.output.status);
    router.refresh();
  }

  async function pollFinalRun() {
    try {
      const res = await fetch(`/api/ia/final-marks/run?explorationId=${explorationId}`, { cache: "no-store" });
      const json = await res.json().catch(() => null);
      if (!res.ok || !json) {
        marksTimer.current = setTimeout(pollFinalRun, 8000);
        return;
      }
      if (!json.run) {
        setGeneratingMarks(false);
        setMarksStage(null);
        return;
      }
      takeFinalRun(json.run);
    } catch {
      marksTimer.current = setTimeout(pollFinalRun, 8000);
    }
  }

  async function generateMarks() {
    if (marks && !window.confirm("Mark this final again? The marks below, with any changes you made, are replaced by new proposals.")) return;
    setGeneratingMarks(true);
    setMarksStage("math");
    setMarksError(null);
    try {
      const res = await fetch("/api/ia/final-marks/run", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ explorationId }),
      });
      const json = await res.json().catch(() => null);
      if (!res.ok) {
        setGeneratingMarks(false);
        setMarksStage(null);
        setMarksError((json && json.error) ?? `Failed to mark the final (${res.status}).`);
        return;
      }
      takeFinalRun(json.run);
    } catch {
      setGeneratingMarks(false);
      setMarksStage(null);
      setMarksError("Network error — could not reach the server.");
    }
  }

  // A marking started earlier (this page was closed or reloaded meanwhile) is picked up again.
  useEffect(() => {
    void pollFinalRun();
    return () => {
      if (marksTimer.current) clearTimeout(marksTimer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [explorationId]);

  /** `next` saves marks that are not in state yet (a highlight just added or taken off). */
  async function saveMarks(next?: IaFinalMarks): Promise<boolean> {
    const content = next ?? marks;
    if (!content || marksOutputId == null) return false;
    setSavingMarks(true);
    try {
      const res = await fetch("/api/ia/final-marks/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ outputId: marksOutputId, content }),
      });
      if (!res.ok) setMarksError(`Not saved (error ${res.status}).`);
      return res.ok;
    } catch {
      setMarksError("Not saved — could not reach the app.");
      return false;
    } finally {
      setSavingMarks(false);
    }
  }

  // The final's highlights: the evidence for each mark. Adding or removing one is
  // saved at once, and the page data is read again so words are found on the page.
  const [finalActiveId, setFinalActiveId] = useState<string | null>(null);
  const serverFinalLocated = finalView && finalDoc && finalView.documentId === finalDoc.id ? finalView.located : {};
  const finalLocated: Record<string, LocatedTarget> = {
    ...serverFinalLocated,
    ...Object.fromEntries(
      finalTargets(marks)
        .filter((t) => t.box)
        .map((t) => [t.id, { page: t.box!.page, boxes: [t.box!.box], exact: true }])
    ),
  };
  function changeEvidence(change: (m: IaFinalMarks) => IaFinalMarks) {
    if (!marks) return;
    const next = change(marks);
    setMarks(next);
    void saveMarks(next).then((ok) => {
      if (ok) router.refresh();
    });
  }
  function addFinalEvidence(criterion: string, h: Omit<IaOwnHighlight, "id">) {
    changeEvidence((m) => ({
      ...m,
      criteria: m.criteria.map((c) =>
        c.criterion === criterion
          ? {
              ...c,
              evidence: [
                ...c.evidence,
                h.box && h.page
                  ? { quote: "", location: `p. ${h.page}`, why: h.comment, own: true, page: h.page, box: h.box }
                  : { quote: h.quote ?? "", location: "", why: h.comment, own: true },
              ],
            }
          : c
      ),
    }));
  }
  function removeFinalEvidence(id: string) {
    const m = /^ev-([^-]+)-(\d+)$/.exec(id);
    if (!m) return;
    const [, key, i] = m;
    changeEvidence((prev) => ({
      ...prev,
      criteria: prev.criteria.map((c) =>
        c.criterion === key ? { ...c, evidence: c.evidence.map((e, k) => (k === Number(i) ? { ...e, removed: true } : e)) } : c
      ),
    }));
    setFinalActiveId(null);
  }

  /** Saves first, so the file is built from the marks as they are on screen. */
  async function downloadFinalPdf(which: "teacher" | "moderator" | "notes") {
    if (!(await saveMarks())) return;
    const a = document.createElement("a");
    a.href = `/api/ia/final-marks/pdf?explorationId=${explorationId}&which=${which}`;
    a.download = "";
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  async function approveMarks() {
    if (marksOutputId == null) return;
    setApprovingMarks(true);
    try {
      const res = await fetch("/api/ia/final-marks/approve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ outputId: marksOutputId, explorationId }),
      });
      const json = await res.json().catch(() => null);
      if (res.ok) {
        setMarksStatus(json.output.status);
        router.refresh();
      }
    } finally {
      setApprovingMarks(false);
    }
  }

  const liveTotal = marks ? marks.criteria.reduce((sum, c) => sum + (c.final ?? c.proposed), 0) : 0;
  const pct = Math.round((liveTotal / iaTotal) * 100);

  return (
    <IaSchemeContext.Provider value={{ criteria, total: iaTotal }}>
    <div className="space-y-8">
      {/* Draft */}
      <section className="look-panel rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-semibold">Draft</h2>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          {draftDoc ? (
            <span className="text-slate-600">
              Uploaded: {draftDoc.original_name} ({draftDoc.uploaded_at.slice(0, 10)})
            </span>
          ) : (
            <span className="text-slate-400">No draft uploaded yet.</span>
          )}
          <FileUploadButton
            label={draftDoc ? "Re-upload draft" : "Upload draft"}
            uploading={uploadingKind === "draft"}
            onFile={(f) => uploadFile("draft", f)}
          />
        </div>
        {draftDoc && <div className="mt-1"><LengthNote label="Draft length" count={wordCount(draftDoc.text)} mathematics={mathematics} /></div>}
        {uploadError && <p className="mt-2 text-sm text-rose-700">{uploadError}</p>}

        {draftDoc && (
          <div className="mt-4">
            {mathematics && (
            <CalibrationPanel
              explorationId={explorationId}
              initialMarking={markingText}
              onMarkingChange={setMarkingText}
              initialReview={reviewFromRun !== undefined ? reviewFromRun : calibrationReview}
              key={reviewFromRun?.comparedAt ?? calibrationReview?.comparedAt ?? "none"}
              hasFeedback={hasCriteria}
              feedbackGeneratedAt={feedback?.generatedAt ?? null}
              currentLevels={Object.fromEntries((feedback?.criteria ?? []).map((c) => [c.criterion, c.level ?? 0]))}
              onUseMyLevels={(levels) =>
                setFeedback((prev) =>
                  prev
                    ? { ...prev, criteria: prev.criteria.map((c) => (c.criterion in levels ? { ...c, level: levels[c.criterion] } : c)) }
                    : prev
                )
              }
            />
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={runEverything}
                disabled={runningAll || generatingFeedback || runningMath || writingStudent}
                title={
                  mathematics
                    ? `Math check${mathIsForThisDraft ? " (reused)" : ""} → criteria → student feedback${markingText.trim() ? " → comparison with your marking" : ""}`
                    : "Criteria → student feedback"
                }
                className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {runningAll ? (runStage === "criteria" && !mathematics ? "Judging the criteria…" : STAGE_LABEL[runStage ?? ""]) ?? "Running everything…" : hasCriteria ? "Run everything again" : "Run everything"}
              </button>
              <span className="text-xs text-slate-500">
                {mathematics ? (
                  <>
                    {mathIsForThisDraft ? "math check (reused)" : "math check"} → criteria → student feedback
                    {markingText.trim() ? " → comparison with your marking" : ""}
                  </>
                ) : (
                  "criteria → student feedback"
                )}
              </span>
            </div>
            <details className="mt-2">
              <summary className="cursor-pointer text-xs text-slate-500">Run one step only</summary>
              <div className="mt-1 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={generateFeedback}
                  disabled={runningAll || generatingFeedback || runningMath}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100 disabled:opacity-50"
                >
                  {generatingFeedback ? "Generating…" : hasCriteria ? "Regenerate the criteria" : "Generate draft feedback"}
                </button>
                {mathematics && (
                <button
                  type="button"
                  onClick={runMathCheckOnly}
                  disabled={runningAll || generatingFeedback || runningMath}
                  className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100 disabled:opacity-50"
                >
                  {runningMath ? "Checking the math…" : mathIsForThisDraft ? "Run math check again" : "Run math check only"}
                </button>
                )}
              </div>
            </details>
            {runNotes.length > 0 && (
              <ul className="mt-2 list-disc pl-5 text-xs text-amber-800">
                {runNotes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            )}
            {mathIsForThisDraft && !generatingFeedback && (
              <p className="mt-1 text-xs text-slate-500">
                Generating feedback reuses this draft&rsquo;s math check (and your edits to it); use
                &ldquo;Run math check again&rdquo; to redo it.
              </p>
            )}
            {feedback && !hasCriteria && (
              <p className="mt-1 text-xs text-slate-500">
                Only the math check has run so far — generate draft feedback for the criteria.
              </p>
            )}
            {feedbackError && <p className="mt-2 text-sm text-rose-700">{feedbackError}</p>}

            {feedback && (
              <LocateContext.Provider
                value={{
                  located: viewLocated,
                  locate: (id) => {
                    setActiveId(id);
                    scrollToHighlight(id);
                  },
                }}
              >
              <div
                className={
                  draftView
                    ? "mt-4 grid grid-cols-1 gap-6 lg:h-[calc(100vh-6rem)] lg:min-h-[34rem] lg:grid-cols-2"
                    : "mt-4"
                }
              >
                {draftView && (
                  <div className="flex min-h-0 flex-col">
                    <DraftViewer
                      documentId={draftView.documentId}
                      pageCount={draftView.pageCount}
                      targets={feedbackTargets(feedback)}
                      located={viewLocated}
                      activeId={activeId}
                      onSelect={(id) => {
                        setActiveId(id);
                        scrollToNote(id);
                      }}
                      {...(mathematics ? {} : { names: Object.fromEntries(criteria.map((c) => [c.key, c.name])) })}
                      canRemove={(id) => /^(ev|ck|math|own)-/.test(id)}
                      onRemove={removeHighlight}
                      addable={{
                        criteria: feedback.criteria.map((c) => ({ key: c.criterion, name: nameOf(c.criterion) })),
                        onAdd: addOwnHighlight,
                      }}
                    />
                  </div>
                )}
              <div className={(draftView ? "min-h-0 min-w-0 overflow-auto pr-1 " : "") + "space-y-4"}>
                {!draftView && draftDoc && /\.docx$/i.test(draftDoc.original_name ?? "") && (
                  <p className="rounded-md border border-slate-200 bg-slate-50 p-2 text-xs text-slate-600">
                    This draft is a Word file, so the paper can&rsquo;t be shown beside the feedback. To see
                    it with highlights, save it as a PDF and use &ldquo;Re-upload draft&rdquo; — this
                    feedback stays and is placed on the PDF&rsquo;s pages.
                  </p>
                )}
                <p className="text-xs text-slate-500">
                  Green: above half the criterion&rsquo;s points on this draft; orange: half or below.
                  Levels and comments are editable, and save as you go.
                  {(feedback.mathCheck || feedback.mathCheckError) && (
                    <>
                      {" "}
                      <button
                        type="button"
                        onClick={() =>
                          document.getElementById("math-check-section")?.scrollIntoView({ block: "start", behavior: "smooth" })
                        }
                        className="underline hover:text-slate-800"
                      >
                        Math check ↓
                      </button>
                    </>
                  )}
                </p>
                {mathState !== "ok" && (
                  <div role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
                    <p>{MATH_STATE_TEXT[mathState]}</p>
                    <button
                      type="button"
                      onClick={mathState === "no-math" ? runMathCheckOnly : generateFeedback}
                      disabled={generatingFeedback || runningMath}
                      className="mt-2 rounded-md bg-amber-700 px-3 py-1.5 text-sm font-medium text-white hover:bg-amber-800 disabled:opacity-50"
                    >
                      {mathState === "no-math"
                        ? runningMath ? "Checking the math…" : "Run math check"
                        : generatingFeedback ? "Regenerating…" : "Regenerate feedback"}
                    </button>
                  </div>
                )}
                {feedback.criteria.map((c, idx) => (
                  <CriterionFeedback
                    key={c.criterion}
                    mark={c}
                    max={maxOf(c.criterion)}
                    rubric={rubric.find((r) => r.criterion === c.criterion)}
                    meanings={itemMeanings}
                    onChange={(next) =>
                      setFeedback((prev) => {
                        if (!prev) return prev;
                        const criteria = prev.criteria.map((x, i) => (i === idx ? next : x));
                        return { ...prev, criteria };
                      })
                    }
                  />
                ))}
              </div>
              </div>

              {(feedback.mathCheck || feedback.mathCheckError) && (
                <section
                  id="math-check-section"
                  aria-label="Math check"
                  className="mt-8 scroll-mt-4 border-t border-slate-200 pt-6"
                >
                  <MathCheckPanel
                    check={feedback.mathCheck}
                    error={feedback.mathCheckError}
                    onChange={(mathCheck) => setFeedback((prev) => (prev ? { ...prev, mathCheck } : prev))}
                  />
                </section>
              )}

              <div className="mt-6 space-y-4 border-t border-slate-200 pt-6">
                <div>
                  <label className="block text-sm font-medium text-slate-700">Summary (for you)</label>
                  <textarea
                    value={feedback.summary}
                    onChange={(e) =>
                      setFeedback((prev) => (prev ? { ...prev, summary: e.target.value } : prev))
                    }
                    rows={3}
                    className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div className="rounded-md border border-indigo-200 bg-indigo-50/60 p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-slate-700">Written feedback for the student</p>
                      <p className="text-xs text-slate-500">
                        {feedback.studentFeedbackAt
                          ? `Written ${new Date(feedback.studentFeedbackAt).toLocaleString()} from your reviewed levels, checklist, comments and the math findings. Edit below, or write it again after changes.`
                          : "Review the levels, checklist and your comments above, then write the per-criterion feedback the student receives (level, why, and what is incorrect, missing or could be improved, with where)."}
                      </p>
                    </div>
                    <span className="flex items-center gap-2">
                      {feedback.criteria.some((c) => c.studentFeedback?.trim()) && (
                        <CopyButton text={studentFeedbackText(feedback, criteria)} label={`Copy feedback (${criteria[0]?.key ?? "A"}–${criteria[criteria.length - 1]?.key ?? "E"} + overall)`} />
                      )}
                      <button
                        type="button"
                        onClick={writeStudentFeedback}
                        disabled={writingStudent || generatingFeedback || runningMath || !hasCriteria}
                        className="rounded-md bg-indigo-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        {writingStudent ? "Writing…" : feedback.studentFeedbackAt ? "Write student feedback again" : "Write student feedback"}
                      </button>
                    </span>
                  </div>
                  {feedback.criteria.some((c) => c.studentFeedback !== undefined) && (
                    <div className="mt-3 space-y-3">
                      {feedback.criteria.map((c) => (
                        <div key={c.criterion} className="rounded-md border border-indigo-100 bg-white p-2">
                          <span className="text-sm font-medium text-slate-800">
                            {c.criterion} · {nameOf(c.criterion)} — {c.level}/{maxOf(c.criterion)}
                          </span>
                          <textarea
                            value={c.studentFeedback ?? ""}
                            onChange={(e) =>
                              setFeedback((prev) =>
                                prev
                                  ? { ...prev, criteria: prev.criteria.map((x) => (x.criterion === c.criterion ? { ...x, studentFeedback: e.target.value } : x)) }
                                  : prev
                              )
                            }
                            rows={Math.min(14, Math.max(4, Math.ceil((c.studentFeedback ?? "").length / 110)))}
                            className="mt-1 w-full rounded-md border border-slate-200 px-2 py-1.5 text-sm leading-relaxed"
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
                <ToddleComment
                  value={feedback.toddleComment ?? ""}
                  onChange={(v) => setFeedback((prev) => (prev ? { ...prev, toddleComment: v } : prev))}
                />
              </div>
              </LocateContext.Provider>
            )}
            {feedback && (
                <div className="sticky bottom-0 z-20 -mx-4 mt-6 flex flex-wrap items-center gap-3 border-t border-slate-200 bg-white/95 px-4 py-2 shadow-[0_-2px_8px_rgba(15,23,42,0.06)] backdrop-blur">
                  {hasCriteria && <LevelStrip criteria={feedback.criteria} />}
                  <span className="text-xs" role="status" aria-live="polite">
                    {saveError ? (
                      <span className="text-rose-700">{saveError}</span>
                    ) : savingFeedback ? (
                      <span className="text-slate-500">Saving…</span>
                    ) : unsaved ? (
                      <span className="text-amber-700">Unsaved changes</span>
                    ) : (
                      <span className="text-emerald-700">✓ Saved</span>
                    )}
                  </span>
                  <span className="ml-auto flex flex-wrap items-center gap-2">
                    {reapprove && feedbackStatus !== "approved" && (
                      <span className="rounded bg-amber-100 px-2 py-1 text-xs font-medium text-amber-900">
                        Rewritten: read the new student feedback, then approve again
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={approveFeedback}
                      disabled={approvingFeedback || feedbackStatus === "approved" || !hasCriteria}
                      className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                    >
                      {feedbackStatus === "approved"
                        ? "Approved ✓"
                        : approvingFeedback
                          ? "Approving…"
                          : "Approve feedback"}
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadPdf("teacher")}
                      disabled={savingFeedback}
                      className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-100 disabled:opacity-50"
                    >
                      Teacher PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadPdf("student-feedback")}
                      disabled={savingFeedback}
                      title="A separate document for the student: colour key, levels and the written feedback per criterion"
                      className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-100 disabled:opacity-50"
                    >
                      Student feedback PDF
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadPdf("student")}
                      disabled={savingFeedback}
                      title="The student's draft with only the highlights that need fixing; each note opens on click (or hover). No corrections."
                      className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-100 disabled:opacity-50"
                    >
                      Annotated draft
                    </button>
                    <button
                      type="button"
                      onClick={() => downloadPdf("student-visible")}
                      disabled={savingFeedback}
                      title="The same comments printed in the margins beside the draft, colour-coded and numbered to match their highlights. Nothing to click, so it also works on paper."
                      className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-100 disabled:opacity-50"
                    >
                      Annotated draft, comments printed
                    </button>
                    <button
                      type="button"
                      onClick={tidyComments}
                      disabled={savingFeedback || tidying || !hasCriteria}
                      aria-busy={tidying}
                      title="Puts the comments on both annotated drafts in plain words for the student and folds comments that say the same thing into one. Levels, written feedback and approval are not changed. Your own notes are kept as you wrote them."
                      className="rounded-md border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium hover:bg-slate-100 disabled:opacity-50"
                    >
                      {tidying
                        ? "Rewriting the comments… (about a minute)"
                        : feedback?.studentMergesAt
                          ? "Rewrite the comments for the student again"
                          : "Rewrite the comments for the student"}
                    </button>
                  </span>
                  {(tidyNote || (hasCriteria && !feedback?.studentMergesAt)) && (
                    <p className={`w-full text-xs ${tidyNote ? "text-emerald-700" : "text-amber-700"}`}>
                      {tidyNote ??
                        "The comments on the annotated drafts are still in the tool's own wording, and some repeat. “Rewrite the comments for the student” puts them in plain words, once each."}
                    </p>
                  )}
                </div>
            )}
          </div>
        )}
      </section>

      {/* Final */}
      <section className="look-panel rounded-lg border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-semibold">Final submission</h2>
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          {finalDoc ? (
            <span className="text-slate-600">
              Uploaded: {finalDoc.original_name} ({finalDoc.uploaded_at.slice(0, 10)})
            </span>
          ) : (
            <span className="text-slate-400">No final submission uploaded yet.</span>
          )}
          <FileUploadButton
            label={finalDoc ? "Re-upload final" : "Upload final"}
            uploading={uploadingKind === "final"}
            onFile={(f) => uploadFile("final", f)}
          />
        </div>
        {finalDoc && <div className="mt-1"><LengthNote label="Final length" count={wordCount(finalDoc.text)} mathematics={mathematics} /></div>}

        {finalDoc && (
          <div className="mt-4">
            <button
              type="button"
              onClick={generateMarks}
              disabled={generatingMarks}
              className="rounded-md bg-slate-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-slate-700 disabled:opacity-50"
            >
              {generatingMarks
                ? FINAL_STAGE_WORDS[marksStage ?? "math"] ?? "Marking…"
                : marks
                  ? "Mark the final again"
                  : "Mark the final"}
            </button>
            <p className="mt-2 text-xs text-slate-500">
              {mathematics ? "Rechecks the mathematics, looks" : "Looks"} for what was done about the draft feedback,
              then marks against the rubric{mathematics ? " and the checklist" : ""}. It takes a few minutes. The
              evidence and justification are written for the IB moderator, not for the student.
            </p>
            {marksError && <p className="mt-2 text-sm text-rose-700">{marksError}</p>}

            {marks && (
              <div className="mt-4 space-y-4">
                {finalView && finalDoc && finalView.documentId === finalDoc.id ? (
                  <div className="h-[80vh] min-h-[34rem]">
                    <DraftViewer
                      documentId={finalView.documentId}
                      pageCount={finalView.pageCount}
                      targets={finalTargets(marks)}
                      located={finalLocated}
                      activeId={finalActiveId}
                      onSelect={setFinalActiveId}
                      {...(mathematics ? {} : { names: Object.fromEntries(criteria.map((c) => [c.key, c.name])) })}
                      canRemove={(id) => /^ev-/.test(id)}
                      onRemove={removeFinalEvidence}
                      addable={{
                        criteria: marks.criteria.map((c) => ({ key: c.criterion, name: nameOf(c.criterion) })),
                        onAdd: addFinalEvidence,
                      }}
                      moderator
                    />
                  </div>
                ) : (
                  /\.docx?$/i.test(finalDoc.original_name ?? "") && (
                    <p className="rounded-md border border-slate-200 bg-slate-50 p-2 text-xs text-slate-600">
                      This final is a Word file, so it cannot be shown or annotated here. Save it as a PDF and use
                      &ldquo;Re-upload final&rdquo; to get the highlights and the moderator copy.
                    </p>
                  )
                )}
                <p className="text-xs text-slate-500">
                  Each highlight is evidence for a mark and is printed, with its reason, in the margin of the moderator
                  copy. Use &ldquo;+ Add a highlight&rdquo; for your own, click one and &ldquo;Remove this
                  highlight&rdquo; to take it off, and edit any reason under its criterion below.
                </p>
                <FinalFollowUp marks={marks} nameOf={nameOf} />
                <FinalMathRecheck marks={marks} />
                {marks.criteria.map((c, idx) => (
                  <CriterionMarkPanel
                    key={c.criterion}
                    mark={c}
                    max={maxOf(c.criterion)}
                    onChange={(next) =>
                      setMarks((prev) => {
                        if (!prev) return prev;
                        const criteria = prev.criteria.map((x, i) => (i === idx ? next : x));
                        return { ...prev, criteria };
                      })
                    }
                  />
                ))}
                <div className="rounded-md bg-slate-50 p-3 text-sm font-semibold">
                  IA mark: {liveTotal} / {iaTotal} <span className="font-normal text-slate-500">({pct}%)</span>
                </div>
                {marks.authenticity && <AuthenticityPanel authenticity={marks.authenticity} />}
                <ToddleComment
                  value={marks.toddleComment ?? ""}
                  onChange={(v) => setMarks((prev) => (prev ? { ...prev, toddleComment: v } : prev))}
                />
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void saveMarks()}
                    disabled={savingMarks}
                    className="rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100 disabled:opacity-50"
                  >
                    {savingMarks ? "Saving…" : "Save changes"}
                  </button>
                  <button
                    type="button"
                    onClick={approveMarks}
                    disabled={approvingMarks || marksStatus === "approved"}
                    className="rounded-md bg-emerald-600 px-3 py-1.5 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {marksStatus === "approved" ? "Approved ✓" : approvingMarks ? "Approving…" : "Approve marks"}
                  </button>
                </div>
                <div className="flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-slate-600">Download:</span>
                  <button
                    type="button"
                    onClick={() => void downloadFinalPdf("teacher")}
                    disabled={savingMarks}
                    title="For you: the annotated final, then the marks beside the draft levels, what was done about the draft feedback, the math recheck and the authenticity notes."
                    className="rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-100 disabled:opacity-50"
                  >
                    Teacher copy
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadFinalPdf("moderator")}
                    disabled={savingMarks || !finalView}
                    title={
                      finalView
                        ? "For the IB: the final with the evidence for each mark highlighted and explained in the margin. No name, no advice, none of your notes."
                        : "The final has to be a PDF to be annotated."
                    }
                    className="rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-100 disabled:opacity-50"
                  >
                    Moderator copy
                  </button>
                  <button
                    type="button"
                    onClick={() => void downloadFinalPdf("notes")}
                    disabled={savingMarks}
                    title="For the IB: the marks and the comment for each criterion, on a separate page."
                    className="rounded-md border border-slate-300 px-3 py-1.5 font-medium hover:bg-slate-100 disabled:opacity-50"
                  >
                    Moderator notes
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      {/* Draft → final progress */}
      {feedback && marks && <DraftFinalDelta feedback={feedback} marks={marks} />}
    </div>
    </IaSchemeContext.Provider>
  );
}

function FileUploadButton({
  label,
  uploading,
  onFile,
}: {
  label: string;
  uploading: boolean;
  onFile: (f: File) => void;
}) {
  return (
    <label className="cursor-pointer rounded-md border border-slate-300 px-3 py-1.5 text-sm font-medium hover:bg-slate-100">
      {uploading ? "Uploading…" : label}
      <input
        type="file"
        accept=".docx,.pdf"
        className="hidden"
        disabled={uploading}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onFile(file);
          e.target.value = "";
        }}
      />
    </label>
  );
}

function ToddleComment({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="rounded-md border border-indigo-200 bg-indigo-50/60 p-3">
      <div className="flex items-center justify-between">
        <label className="text-sm font-medium text-slate-700">Overall comment (Toddle; also closes the student PDF)</label>
        <CopyButton text={value} />
      </div>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={4}
        placeholder="A short, student-facing comment ready to paste into Toddle."
        className="mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm"
      />
    </div>
  );
}

function AuthenticityPanel({ authenticity }: { authenticity: { level: "ok" | "look"; notes: string[] } }) {
  const look = authenticity.level === "look";
  return (
    <div
      className={`rounded-md border p-3 text-sm ${
        look ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-slate-50"
      }`}
    >
      <p className="font-medium text-slate-700">
        Authenticity {look ? "— worth a look" : "— nothing flagged"}
      </p>
      {look ? (
        <>
          <ul className="mt-1 list-disc space-y-1 pl-5 text-slate-700">
            {authenticity.notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-slate-500">
            This is not a plagiarism or AI verdict — just internal inconsistencies to confirm with the
            student before you sign the authenticity statement.
          </p>
        </>
      ) : (
        <p className="mt-1 text-slate-600">No internal voice or consistency issues stood out.</p>
      )}
    </div>
  );
}

/** The levels at a glance, coloured by band; each chip shows its criterion's card. */
function LevelStrip({ criteria }: { criteria: IaDraftCriterionFeedback[] }) {
  const { maxOf, nameOf, total: iaTotal } = useIaScheme();
  const total = criteria.reduce((sum, c) => sum + (c.level ?? 0), 0);
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {criteria.map((c) => {
        const max = maxOf(c.criterion);
        const b = band(c.level ?? 0, max);
        return (
          <button
            key={c.criterion}
            type="button"
            onClick={() => document.getElementById(`crit-card-${c.criterion}`)?.scrollIntoView({ block: "start", behavior: "smooth" })}
            title={nameOf(c.criterion)}
            className={`rounded-full px-2 py-0.5 text-xs font-semibold ${b.badge}`}
          >
            {c.criterion} {c.level}/{max}
          </button>
        );
      })}
      <span className="ml-1 text-sm font-semibold text-slate-700 tabular-nums">{total}/{iaTotal}</span>
    </span>
  );
}

function CriterionFeedback({
  mark,
  max,
  rubric,
  meanings,
  onChange,
}: {
  mark: IaDraftCriterionFeedback;
  max: number;
  rubric: RubricCriterion | undefined;
  meanings: Record<string, string>;
  onChange: (next: IaDraftCriterionFeedback) => void;
}) {
  const { nameOf } = useIaScheme();
  const level = mark.level ?? 0;
  const b = band(level, max);
  const evidence = mark.evidence ?? [];
  return (
    <div id={`crit-card-${mark.criterion}`} className={`rounded-md border border-l-4 border-slate-200 ${b.border} scroll-mt-2 p-3`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-600">
          Criterion {mark.criterion} · {nameOf(mark.criterion)}
        </h3>
        <div className="flex items-center gap-2">
          <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${b.badge}`}>{b.label}</span>
          <label className="text-xs font-medium text-slate-600">Level</label>
          <select
            value={level}
            onChange={(e) => onChange({ ...mark, level: Number(e.target.value) })}
            className="rounded-md border border-slate-300 px-2 py-1 text-sm"
          >
            {Array.from({ length: max + 1 }, (_, i) => i).map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          <span className="text-xs text-slate-400">/ {max}</span>
        </div>
      </div>

      <ChecklistPanel
        rubric={rubric}
        marks={mark.checklist ?? []}
        level={level}
        meanings={meanings}
        onChange={(checklist) => onChange({ ...mark, checklist })}
      />
      {evidence.length > 0 && (
        <details className="mt-3 rounded border border-slate-200 bg-slate-50 p-2">
          <summary className="cursor-pointer text-sm font-medium text-slate-700">
            Evidence in the draft — {evidence.length} quote{evidence.length === 1 ? "" : "s"}
            {evidence.some((e) => e.kind === "issue") && (
              <span className="text-rose-700"> · {evidence.filter((e) => e.kind === "issue").length} to fix</span>
            )}
          </summary>
          <ul className="mt-2 space-y-1 text-sm">
            {evidence.map((e, i) => (
              <li
                key={i}
                id={noteDomId(evidenceId(mark.criterion, i))}
                className={`rounded transition-shadow ${e.removed ? "text-slate-400 line-through" : "text-slate-700"}`}
              >
                <button
                  type="button"
                  onClick={() =>
                    onChange({ ...mark, evidence: evidence.map((x, k) => (k === i ? { ...x, removed: !x.removed } : x)) })
                  }
                  title={e.removed ? "Put this highlight back" : "Take this highlight off the draft and the PDFs"}
                  className="mr-1 rounded border border-slate-300 bg-white px-1 text-[11px] text-slate-600 no-underline hover:bg-slate-100"
                >
                  {e.removed ? "Restore" : "×"}
                </button>
                {e.kind && (
                  <span className={`mr-1 rounded px-1 text-[10px] uppercase ${e.kind === "issue" ? "bg-rose-100 text-rose-800" : "bg-emerald-100 text-emerald-800"}`}>
                    {e.kind}
                  </span>
                )}
                <span className="font-medium">&ldquo;{e.quote}&rdquo;</span>{" "}
                <span className="text-xs text-slate-400">— {e.location}</span>
                <LocateButton id={evidenceId(mark.criterion, i)} />
                {e.why && <span className="block text-xs text-slate-600">{e.why}</span>}
              </li>
            ))}
          </ul>
        </details>
      )}

      {(mark.ownHighlights ?? []).length > 0 && (
        <div className="mt-3 rounded border border-blue-200 bg-blue-50/50 p-2">
          <p className="text-sm font-medium text-slate-700">Your highlights</p>
          <ul className="mt-1 space-y-2 text-sm">
            {(mark.ownHighlights ?? []).map((h) => {
              const id = ownId(mark.criterion, h.id);
              const set = (patch: Partial<IaOwnHighlight>) =>
                onChange({ ...mark, ownHighlights: (mark.ownHighlights ?? []).map((x) => (x.id === h.id ? { ...x, ...patch } : x)) });
              return (
                <li key={h.id} id={noteDomId(id)} className="rounded transition-shadow">
                  <div className="flex flex-wrap items-center gap-1 text-xs text-slate-600">
                    <select
                      value={h.kind}
                      onChange={(e) => set({ kind: e.target.value as IaOwnHighlight["kind"] })}
                      className="rounded border border-slate-300 px-1 py-0.5 text-[11px]"
                    >
                      <option value="issue">to fix</option>
                      <option value="strength">strength</option>
                    </select>
                    <span className="min-w-0 flex-1 truncate">
                      {h.box ? `A box on page ${h.page}` : <>&ldquo;{h.quote}&rdquo;</>}
                    </span>
                    <LocateButton id={id} />
                    <button
                      type="button"
                      onClick={() =>
                        onChange({ ...mark, ownHighlights: (mark.ownHighlights ?? []).filter((x) => x.id !== h.id) })
                      }
                      className="rounded border border-slate-300 bg-white px-1.5 text-[11px] hover:bg-slate-100"
                    >
                      Remove
                    </button>
                  </div>
                  <textarea
                    value={h.comment}
                    onChange={(e) => set({ comment: e.target.value })}
                    rows={2}
                    className="mt-1 w-full rounded border border-slate-300 px-2 py-1 text-sm"
                  />
                </li>
              );
            })}
          </ul>
          <p className="mt-1 text-xs text-slate-500">
            &ldquo;To fix&rdquo; highlights are on the student&rsquo;s copy too; strengths only on yours. If words are not
            found on the page (no &ldquo;p.&rdquo; button), copy them again exactly as they are in the draft.
          </p>
        </div>
      )}

      <ListField label="Strengths" items={mark.strengths} onChange={(items) => onChange({ ...mark, strengths: items })} />
      <ListField label="To reach the next band" items={mark.gaps} onChange={(items) => onChange({ ...mark, gaps: items })} />
      <ListField
        label="Suggested fixes"
        items={mark.suggestions}
        onChange={(items) => onChange({ ...mark, suggestions: items })}
      />
      <div className="mt-2">
        <label className="block text-xs font-medium text-slate-500">Your comment on this criterion</label>
        <textarea
          value={mark.teacherComment ?? ""}
          onChange={(e) => onChange({ ...mark, teacherComment: e.target.value })}
          rows={2}
          placeholder="Anything you want to add for this criterion"
          className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
        />
      </div>
    </div>
  );
}

function ListField({
  label,
  items,
  onChange,
}: {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
}) {
  return (
    <div className="mt-2">
      <label className="block text-xs font-medium text-slate-500">{label} (one per line)</label>
      <textarea
        value={items.join("\n")}
        onChange={(e) => onChange(e.target.value.split("\n"))}
        rows={Math.max(2, items.length)}
        className="mt-1 w-full rounded-md border border-slate-300 px-2 py-1.5 text-sm"
      />
    </div>
  );
}

function CriterionMarkPanel({
  mark,
  max,
  onChange,
}: {
  mark: IaCriterionMark;
  max: number;
  onChange: (next: IaCriterionMark) => void;
}) {
  const { nameOf } = useIaScheme();
  const finalValue = mark.final ?? mark.proposed;
  const b = band(finalValue, max);
  return (
    <div className={`rounded-md border border-l-4 border-slate-200 ${b.border} p-3`}>
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-600">
          Criterion {mark.criterion} · {nameOf(mark.criterion)}
        </h3>
        <span className="text-xs text-slate-500">
          Proposed: {mark.proposed} / {max}
        </span>
      </div>
      <div className="mt-2 flex items-center gap-2">
        <label className="text-xs font-medium text-slate-600">Final</label>
        <select
          value={finalValue}
          onChange={(e) => onChange({ ...mark, final: Number(e.target.value) })}
          className="rounded-md border border-slate-300 px-2 py-1 text-sm"
        >
          {Array.from({ length: max + 1 }, (_, i) => i).map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
        </select>
      </div>
      <div className="mt-2 space-y-1 text-sm">
        {mark.evidence.map((e, i) => {
          const set = (patch: Partial<IaEvidence>) =>
            onChange({ ...mark, evidence: mark.evidence.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
          if (e.removed) {
            return (
              <p key={i} className="text-xs text-slate-400">
                <span className="line-through">{e.box ? `Marked area, ${e.location}` : `“${e.quote}”`}</span>{" "}
                <button type="button" onClick={() => set({ removed: false })} className="underline">
                  Put back
                </button>
              </p>
            );
          }
          return (
            <div key={i} className="rounded border border-slate-200 bg-white p-2 text-slate-700">
              <p>
                {e.box ? (
                  <span className="font-medium">Marked area</span>
                ) : (
                  <span className="font-medium">&ldquo;{e.quote}&rdquo;</span>
                )}
                {e.location ? ` — ${e.location}` : ""}
                {e.own && <span className="ml-1 rounded bg-slate-100 px-1 text-[11px] text-slate-600">yours</span>}
                <button
                  type="button"
                  onClick={() => set({ removed: true })}
                  className="ml-2 text-xs text-rose-700 underline"
                  title="Takes this highlight off the final and out of the moderator copy"
                >
                  Remove
                </button>
              </p>
              <textarea
                value={e.why ?? ""}
                onChange={(ev) => set({ why: ev.target.value })}
                rows={2}
                placeholder="What this shows for the criterion (printed beside the highlight)"
                className="mt-1 block w-full rounded border border-slate-300 px-2 py-1 text-sm"
              />
            </div>
          );
        })}
      </div>
      <label className="mt-2 block text-sm font-medium text-slate-700">
        Justification (goes to the moderator; change it if you change the mark)
        <textarea
          value={mark.justification}
          onChange={(e) => onChange({ ...mark, justification: e.target.value })}
          rows={3}
          className="mt-1 block w-full rounded border border-slate-300 px-2 py-1 text-sm font-normal text-slate-800"
        />
      </label>
    </div>
  );
}

/** Deterministic comparison of the draft's evidenced level vs the final mark, per criterion. */
function DraftFinalDelta({ feedback, marks }: { feedback: IaDraftFeedback; marks: IaFinalMarks }) {
  const { nameOf } = useIaScheme();
  const finalByCriterion: Record<string, number> = Object.fromEntries(
    marks.criteria.map((c) => [c.criterion, c.final ?? c.proposed])
  );
  const rows = feedback.criteria
    .filter((c) => c.criterion in finalByCriterion)
    .map((c) => {
      const from = c.level ?? 0;
      const to = finalByCriterion[c.criterion];
      return { criterion: c.criterion, from, to, delta: to - from };
    });
  if (rows.length === 0) return null;
  const totalDelta = rows.reduce((s, r) => s + r.delta, 0);

  return (
    <section className="look-panel rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="text-lg font-semibold">Draft → final progress</h2>
      <p className="mt-1 text-sm text-slate-600">
        How each criterion moved from the level evidenced in the draft to the final mark — a quick read
        on whether the feedback was acted on.
      </p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
              <th className="py-1 pr-4">Criterion</th>
              <th className="py-1 pr-4">Draft</th>
              <th className="py-1 pr-4">Final</th>
              <th className="py-1">Change</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.criterion} className="border-t border-slate-100">
                <td className="py-1.5 pr-4 text-slate-700">
                  {r.criterion} · {nameOf(r.criterion)}
                </td>
                <td className="py-1.5 pr-4 text-slate-600">{r.from}</td>
                <td className="py-1.5 pr-4 text-slate-600">{r.to}</td>
                <td className="py-1.5">
                  <DeltaChip delta={r.delta} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-2 text-sm text-slate-600">
        Overall: <DeltaChip delta={totalDelta} /> across the exploration.
      </p>
    </section>
  );
}

function DeltaChip({ delta }: { delta: number }) {
  if (delta > 0)
    return <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-medium text-emerald-800">▲ +{delta}</span>;
  if (delta < 0)
    return <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-medium text-rose-800">▼ {delta}</span>;
  return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">no change</span>;
}
