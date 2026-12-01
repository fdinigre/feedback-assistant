import path from "node:path";
import { extractFileText } from "@/lib/assessment/extract-text";
import { resolveStoredPath } from "@/lib/assessment/file-paths";
import { paperPreviewPageCount } from "@/lib/assessment/paper-preview";

/**
 * A look at an uploaded paper or markscheme, so the teacher can check what the app
 * has before anything is read from it: a PDF paper's pages as pictures, and for any
 * file the text exactly as the app reads it (Word's automatic numbers and equations
 * included). Folded away until opened.
 */
export async function UploadedFileView({
  assessmentId,
  which,
  storedPath,
}: {
  assessmentId: number;
  which: "paper" | "markscheme";
  storedPath: string | null;
}) {
  if (!storedPath) return null;
  const file = resolveStoredPath(storedPath);
  if (!file) {
    return <p className="mt-2 text-xs text-amber-800">The uploaded file is missing from this computer. Upload it again.</p>;
  }
  const pageCount = which === "paper" ? paperPreviewPageCount(assessmentId, storedPath) : 0;
  let text = "";
  try {
    text = (await extractFileText(file)).join("\n\n").replace(/\n{3,}/g, "\n\n").trim();
  } catch {
    text = "";
  }
  const isWord = path.extname(file).toLowerCase() === ".docx";
  const noun = which === "paper" ? "paper" : "markscheme";

  return (
    <details className="mt-2 rounded-md border border-slate-200 bg-white p-3">
      <summary className="cursor-pointer text-sm font-medium text-slate-800">
        Look at the {noun}
        <span className="ml-2 text-xs font-normal text-slate-600">
          {pageCount > 0 ? `${pageCount} page${pageCount === 1 ? "" : "s"}, and its text as the app reads it` : "its text as the app reads it"}
        </span>
      </summary>
      {pageCount > 0 && (
        <div className="mt-3 space-y-3">
          {Array.from({ length: pageCount }, (_, i) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              key={i}
              src={`/api/paper-pages/${assessmentId}/${i + 1}`}
              alt={`Page ${i + 1} of the paper`}
              loading="lazy"
              className="w-full rounded border border-slate-200"
            />
          ))}
        </div>
      )}
      <p className="mt-3 text-xs text-slate-600">
        {isWord
          ? `The text the AI gets from this Word file. Pictures in it (a diagram, a graph) are not text: ${
              which === "markscheme" ? "they are sent to the AI as pictures beside this text." : "the AI reads the questions without them."
            }`
          : `The text the AI gets from this PDF.${which === "markscheme" ? " Its pages are also sent as pictures, so drawn diagrams are read too." : ""}`}
      </p>
      <pre className="mt-2 max-h-[32rem] overflow-auto whitespace-pre-wrap rounded bg-slate-50 p-3 text-xs leading-relaxed text-slate-800">
        {text || "No text could be read from this file."}
      </pre>
    </details>
  );
}
