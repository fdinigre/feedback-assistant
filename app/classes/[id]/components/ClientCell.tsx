"use client";

import { useState, useTransition } from "react";
import type { Persona, StudentClientRow } from "@/lib/types";
import { saveStudentClientAction, type ClientFields } from "../actions";

function fieldsOf(client: StudentClientRow | null): ClientFields {
  return {
    persona: client?.persona ?? null,
    career: client?.career ?? null,
    city: client?.city ?? null,
    complication: client?.complication ?? null,
    notes: client?.notes ?? null,
  };
}

/**
 * One student's client, editable in place: the persona from a dropdown, and the
 * career, city and complication from that persona's options — or typed, when the
 * student chose something the library doesn't list. Saves as soon as a choice
 * changes. A client found in the student's work shows as such until confirmed.
 */
export function ClientCell({
  studentId,
  client,
  personas,
}: {
  studentId: number;
  client: StudentClientRow | null;
  personas: Persona[];
}) {
  const [fields, setFields] = useState<ClientFields>(() => fieldsOf(client));
  const [source, setSource] = useState<StudentClientRow["source"] | null>(client?.source ?? null);
  const [status, setStatus] = useState<"saved" | "error" | null>(null);
  const [pending, startTransition] = useTransition();

  // A fresh find (router.refresh after the class run) replaces what is shown.
  const [prev, setPrev] = useState(client);
  if (prev !== client) {
    setPrev(client);
    setFields(fieldsOf(client));
    setSource(client?.source ?? null);
  }

  const persona = personas.find((p) => p.name === fields.persona);
  const personaNames = personas.map((p) => p.name);
  const listId = (what: string) => `client-${studentId}-${what}`;

  function save(next: ClientFields) {
    setFields(next);
    setStatus(null);
    startTransition(async () => {
      const res = await saveStudentClientAction(studentId, next);
      if (res.error) setStatus("error");
      else {
        setSource("teacher");
        setStatus("saved");
        setTimeout(() => setStatus((s) => (s === "saved" ? null : s)), 1500);
      }
    });
  }

  const input = "w-full min-w-0 rounded border border-slate-300 bg-white px-1.5 py-1 text-xs";

  return (
    <div className="min-w-[19rem] space-y-1">
      <div className="flex items-center gap-1.5">
        <select
          value={fields.persona ?? ""}
          onChange={(e) => {
            const name = e.target.value || null;
            // A different persona's options don't carry over.
            save(name === fields.persona ? fields : { ...fields, persona: name, career: null, city: null, complication: null });
          }}
          className={`${input} font-medium`}
          aria-label="Client"
        >
          <option value="">— no client —</option>
          {personaNames.map((n) => (
            <option key={n} value={n}>
              {n}
            </option>
          ))}
          {fields.persona && !personaNames.includes(fields.persona) && (
            <option value={fields.persona}>{fields.persona}</option>
          )}
        </select>
        {source === "found" && (
          <button
            type="button"
            onClick={() => save(fields)}
            disabled={pending}
            title={client?.evidence ? `Found in ${client.evidence}` : "Found in the student's work"}
            className="shrink-0 rounded bg-amber-100 px-1.5 py-1 text-[10px] font-semibold text-amber-800 hover:bg-amber-200"
          >
            Found · confirm
          </button>
        )}
        {pending && <span className="shrink-0 text-[10px] text-slate-400">saving…</span>}
        {status === "saved" && <span className="shrink-0 text-[10px] text-emerald-700">saved</span>}
        {status === "error" && <span className="shrink-0 text-[10px] text-red-700">not saved</span>}
      </div>
      {(fields.persona || fields.career || fields.city || fields.complication) && (
        <div className="grid grid-cols-2 gap-1">
          <TextChoice
            value={fields.career}
            options={persona?.careers ?? []}
            listId={listId("career")}
            placeholder="Career"
            onSave={(v) => save({ ...fields, career: v })}
            className={input}
          />
          <TextChoice
            value={fields.city}
            options={persona?.cities ?? []}
            listId={listId("city")}
            placeholder="City"
            onSave={(v) => save({ ...fields, city: v })}
            className={input}
          />
          <div className="col-span-2">
            <TextChoice
              value={fields.complication}
              options={persona?.complications ?? []}
              listId={listId("complication")}
              placeholder="Complication"
              onSave={(v) => save({ ...fields, complication: v })}
              className={input}
            />
          </div>
          <div className="col-span-2">
            <TextChoice
              value={fields.notes}
              options={[]}
              listId={listId("notes")}
              placeholder="Notes (a goal, a changed figure…)"
              onSave={(v) => save({ ...fields, notes: v })}
              className={input}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/** A dropdown of the persona's options that also takes a typed answer. Saves on leaving the field. */
function TextChoice({
  value,
  options,
  listId,
  placeholder,
  onSave,
  className,
}: {
  value: string | null;
  options: string[];
  listId: string;
  placeholder: string;
  onSave: (value: string | null) => void;
  className: string;
}) {
  const [text, setText] = useState(value ?? "");
  const [prev, setPrev] = useState(value);
  if (prev !== value) {
    setPrev(value);
    setText(value ?? "");
  }
  return (
    <>
      <input
        list={options.length > 0 ? listId : undefined}
        value={text}
        placeholder={placeholder}
        title={text || placeholder}
        onChange={(e) => {
          setText(e.target.value);
          // Picking from the list saves at once; typing waits for the field to be left.
          if (options.includes(e.target.value)) onSave(e.target.value);
        }}
        onBlur={() => {
          if ((text.trim() || null) !== (value ?? null)) onSave(text.trim() || null);
        }}
        className={className}
      />
      {options.length > 0 && (
        <datalist id={listId}>
          {options.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      )}
    </>
  );
}
