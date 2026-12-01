"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { findStudentClientAction, readPersonaLibraryAction } from "../actions";

type Candidate = { id: number; name: string };

/**
 * The two jobs above the Client column: read the personas out of the library
 * once, and find each student's client in their latest project. Clients you set
 * or confirmed are left alone.
 */
export function ClientsToolbar({
  classId,
  candidates,
  libraryName,
  personaCount,
  students,
}: {
  classId: number;
  candidates: Candidate[];
  libraryName: string | null;
  personaCount: number;
  /** Students whose client is not yet set or confirmed by her. */
  students: { id: number; name: string }[];
}) {
  const router = useRouter();
  const [docId, setDocId] = useState<number | "">(candidates[0]?.id ?? "");
  const [libraryMsg, setLibraryMsg] = useState<string | null>(null);
  const [reading, startReading] = useTransition();
  const [progress, setProgress] = useState<{ done: number; total: number; notes: string[] } | null>(null);
  const [finding, setFinding] = useState(false);
  const stop = useRef(false);

  function readLibrary() {
    if (docId === "") return;
    setLibraryMsg(null);
    startReading(async () => {
      const res = await readPersonaLibraryAction(classId, docId);
      setLibraryMsg(res.error ?? `${res.count} personas read.`);
      router.refresh();
    });
  }

  async function findAll() {
    stop.current = false;
    setFinding(true);
    const notes: string[] = [];
    setProgress({ done: 0, total: students.length, notes });
    for (let i = 0; i < students.length && !stop.current; i += 1) {
      const s = students[i];
      const res = await findStudentClientAction(s.id);
      if (res.error) notes.push(`${s.name}: ${res.error}`);
      else if (res.status === "none") notes.push(`${s.name}: ${res.reason}`);
      setProgress({ done: i + 1, total: students.length, notes: [...notes] });
    }
    setFinding(false);
    router.refresh();
  }

  return (
    <div className="space-y-2 rounded-md border border-slate-200 bg-slate-50 p-3 text-sm">
      <p className="text-slate-700">
        <span className="font-medium">Clients.</span> Each student advises one client all year. The client set here is
        what the project grader and the report use, rather than working it out from each piece of work.
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-slate-600">
          {libraryName ? `${personaCount} personas from ${libraryName}.` : "No persona library read yet."}
        </span>
        {candidates.length > 0 ? (
          <>
            <select
              value={docId}
              onChange={(e) => setDocId(e.target.value ? Number(e.target.value) : "")}
              className="max-w-[18rem] rounded border border-slate-300 bg-white px-2 py-1 text-xs"
              aria-label="Persona library document"
            >
              {candidates.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={readLibrary}
              disabled={reading || docId === ""}
              className="rounded-md border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium hover:bg-slate-100 disabled:opacity-50"
            >
              {reading ? "Reading…" : libraryName ? "Read the personas again" : "Read the personas"}
            </button>
          </>
        ) : (
          <span className="text-xs text-slate-500">
            Add the persona library to a project&apos;s task documents (in its Setup) to get the dropdowns.
          </span>
        )}
        {libraryMsg && <span className="text-xs text-slate-600">{libraryMsg}</span>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={findAll}
          disabled={finding || students.length === 0}
          className="rounded-md bg-slate-900 px-2.5 py-1 text-xs font-medium text-white hover:bg-slate-700 disabled:opacity-50"
        >
          {finding
            ? `Finding… ${progress?.done ?? 0} of ${progress?.total ?? 0}`
            : students.length === 0
              ? "Every client is confirmed"
              : `Find the clients in the students' work (${students.length})`}
        </button>
        {finding && (
          <button
            type="button"
            onClick={() => (stop.current = true)}
            className="rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100"
          >
            Stop after this student
          </button>
        )}
        <span className="text-xs text-slate-500">
          Reads each student&apos;s latest project. Clients you set or confirmed are left alone; found ones show
          &ldquo;Found · confirm&rdquo; until you check them.
        </span>
      </div>
      {progress && progress.notes.length > 0 && (
        <ul className="list-inside list-disc text-xs text-amber-800">
          {progress.notes.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
