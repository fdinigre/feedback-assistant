import { SubmitButton } from "@/app/_components/SubmitButton";
import { listSubmissionDocuments } from "@/lib/db/queries";
import { removeSubmissionDocument } from "../actions";

const KIND_LABEL = { pdf: "PDF", docx: "Word", sheet: "Spreadsheet", html: "Web page", image: "Picture" } as const;

/**
 * The files on one student's submission beyond its first PDF, and a way to add
 * more: a project's report, spreadsheet, extra PDFs.
 */
export function SubmissionFiles({ submissionId }: { submissionId: number }) {
  const docs = listSubmissionDocuments(submissionId);
  return (
    <div className="mt-2 text-sm">
      {docs.length > 0 && (
        <ul className="space-y-1">
          {docs.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center gap-2 text-slate-700">
              <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs text-slate-600">{KIND_LABEL[d.kind]}</span>
              <span>{d.original_name}</span>
              {(d.kind === "pdf" || d.kind === "image") && d.first_page != null && d.page_count != null && (
                <span className="text-xs text-slate-500">
                  {d.page_count === 1 ? `page ${d.first_page}` : `pages ${d.first_page}–${d.first_page + d.page_count - 1}`}
                </span>
              )}
              {d.kind !== "pdf" && d.kind !== "image" && (
                <form action={removeSubmissionDocument.bind(null, d.id)}>
                  <SubmitButton pendingLabel="Working…" className="text-xs text-slate-500 underline underline-offset-2 hover:text-red-700">
                    Remove
                  </SubmitButton>
                </form>
              )}
            </li>
          ))}
        </ul>
      )}
      <details className="mt-1">
        <summary className="cursor-pointer text-xs text-slate-500">Add files to this submission</summary>
        <form
          action="/api/intake/attach"
          method="POST"
          encType="multipart/form-data"
          className="mt-2 flex flex-wrap items-center gap-2"
        >
          <input type="hidden" name="submissionId" value={submissionId} />
          <input type="file" name="files" multiple required accept=".pdf,.docx,.html,.htm,.xlsx,.xlsm,.csv,.png,.jpg,.jpeg,.webp,.gif" className="text-xs" />
          <SubmitButton pendingLabel="Working…" className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs font-medium hover:bg-slate-50">
            Add
          </SubmitButton>
          <span className="w-full text-xs text-slate-500">
            PDF pages and pictures (screenshots) are added after the pages already here; Word files, web pages
            from Toddle (.html) and spreadsheets are read as text, with names taken out. A scanned PDF or a
            picture can&apos;t be checked for names — crop out a name or profile photo first.
          </span>
        </form>
      </details>
    </div>
  );
}
