"use client";

import { useState } from "react";

/**
 * Downloads one ZIP with an "IA" folder and a subfolder per student: the draft they
 * submitted, their annotated draft and their written-feedback page.
 */
export function IaDownloadAll({
  classId,
  ready,
  approved,
  finalsReady = 0,
  finalsApproved = 0,
}: {
  classId: number;
  /** Students whose feedback was written for their latest draft. */
  ready: number;
  /** Of those, how many are approved. */
  approved: number;
  /** Students whose final marks were made for their latest final. */
  finalsReady?: number;
  /** Of those, how many are approved. */
  finalsApproved?: number;
}) {
  const [finalsApprovedOnly, setFinalsApprovedOnly] = useState(true);
  const finalsCount = finalsApprovedOnly ? finalsApproved : finalsReady;
  const [annotated, setAnnotated] = useState<"student" | "student-visible">("student-visible");
  const [approvedOnly, setApprovedOnly] = useState(true);
  const count = approvedOnly ? approved : ready;
  const href = `/api/ia/download-all?classId=${classId}&annotated=${annotated}${approvedOnly ? "&approvedOnly=1" : ""}`;

  return (
    <section className="look-panel">
      <h2 className="text-lg font-medium">Download all feedback</h2>
      <p className="mt-1 text-sm text-slate-600">
        One ZIP with an IA folder and a folder per student, holding the draft they submitted, their annotated draft and
        their written feedback.
      </p>
      <div className="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
        <label className="flex items-center gap-2 text-slate-600">
          Annotated draft:
          <select
            value={annotated}
            onChange={(e) => setAnnotated(e.target.value as "student" | "student-visible")}
            className="rounded-md border border-slate-300 bg-white px-2 py-1"
          >
            <option value="student-visible">Comments printed</option>
            <option value="student">Comments open on click</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-slate-600">
          <input type="checkbox" checked={approvedOnly} onChange={(e) => setApprovedOnly(e.target.checked)} />
          Approved feedback only
        </label>
        {count > 0 ? (
          <a
            href={href}
            download
            className="rounded-md bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-700"
          >
            Download for {count} student{count === 1 ? "" : "s"}
          </a>
        ) : (
          <span className="rounded-md bg-slate-300 px-3 py-1.5 font-medium text-white">Nothing to download yet</span>
        )}
        {approvedOnly && ready > approved && (
          <span className="text-xs text-amber-700">
            {ready - approved} student{ready - approved === 1 ? " has" : "s have"} feedback not approved yet.
          </span>
        )}
      </div>
      <p className="mt-1 text-xs text-slate-500">
        Students with no feedback, or feedback older than their latest draft, are left out.
      </p>
      {finalsReady > 0 && (
        <>
          <h3 className="mt-5 text-sm font-semibold text-slate-800">Finals</h3>
          <p className="mt-1 text-sm text-slate-600">
            One ZIP with an &ldquo;IA finals&rdquo; folder and a folder per student, holding the final they submitted,
            your teacher copy (annotated, with the comparison to the draft, the follow-up and the math recheck), the
            moderator copy (annotated, for the IB) and the moderator notes (marks and a comment per criterion).
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-3 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
            <label className="flex items-center gap-2 text-slate-600">
              <input type="checkbox" checked={finalsApprovedOnly} onChange={(e) => setFinalsApprovedOnly(e.target.checked)} />
              Approved marks only
            </label>
            {finalsCount > 0 ? (
              <a
                href={`/api/ia/download-finals?classId=${classId}${finalsApprovedOnly ? "&approvedOnly=1" : ""}`}
                download
                className="rounded-md bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-700"
              >
                Download finals for {finalsCount} student{finalsCount === 1 ? "" : "s"}
              </a>
            ) : (
              <span className="rounded-md bg-slate-300 px-3 py-1.5 font-medium text-white">Nothing to download yet</span>
            )}
            {finalsApprovedOnly && finalsReady > finalsApproved && (
              <span className="text-xs text-amber-700">
                {finalsReady - finalsApproved} marked final{finalsReady - finalsApproved === 1 ? " is" : "s are"} not approved yet.
              </span>
            )}
          </div>
          <p className="mt-1 text-xs text-slate-500">
            Finals not marked, or marked before a newer final was uploaded, are left out. A Word final has no moderator copy.
          </p>
        </>
      )}
    </section>
  );
}
