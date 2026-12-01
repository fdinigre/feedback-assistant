import { NextResponse } from "next/server";
import { processUploadedPdf } from "@/lib/intake/process-upload";
import { recomputePageCountWarnings } from "@/lib/intake/batch";
import { parsePagesPerTest, splitPartName, unevenSplitNote } from "@/lib/intake/split";
import { splitPdf } from "@/lib/pdf";
import { getAssessment, listStudents, listSubmissions } from "@/lib/db/queries";
import {
  attachFilesToSubmission,
  createSubmissionFromFiles,
  isSubmissionFile,
  SUBMISSION_FILE_TYPES_MESSAGE,
  studentForFileName,
  type IncomingFile,
} from "@/lib/intake/documents";

/**
 * POST /api/intake/upload
 * multipart/form-data: { assessmentId: string; files: File[]; pagesPerTest?: string }
 *
 * Saves each PDF, rasterizes it, masks page 1, and records a submission row.
 * Corrupt/unreadable files fail individually with a clear per-file error while
 * the rest of the batch continues (spec edge case). Works as a plain HTML form
 * submission (no client JS): responds with a redirect back to the submissions
 * page, carrying per-file failures in the query string for display.
 *
 * With "pages per test", each file is a whole class scanned in one go: it is cut
 * into tests of that many pages, in scan order, and each becomes a submission of
 * its own — exactly as if it had been uploaded on its own.
 */
export async function POST(request: Request) {
  const formData = await request.formData();
  const assessmentIdRaw = formData.get("assessmentId");
  const assessmentId = Number(assessmentIdRaw);

  if (!assessmentIdRaw || !Number.isInteger(assessmentId)) {
    return NextResponse.json({ error: "Missing or invalid assessmentId." }, { status: 400 });
  }

  const files = formData.getAll("files").filter((f): f is File => f instanceof File);
  if (formData.get("byName") === "on") return uploadByStudentName(request, assessmentId, files);
  const pagesPerTest = parsePagesPerTest(formData.get("pagesPerTest"));

  let uploaded = 0;
  const failed: { filename: string; error: string }[] = [];
  const notes: string[] = [];

  if (pagesPerTest === "invalid") {
    failed.push({ filename: "Pages per test", error: "must be a whole number of 1 or more — nothing was uploaded." });
  } else {
    for (const file of files) {
      if (!file.name.toLowerCase().endsWith(".pdf")) {
        failed.push({
          filename: file.name,
          error: isSubmissionFile(file.name)
            ? "Word files, web pages, spreadsheets and pictures are for projects: tick \"Match files to students by name\" to upload them."
            : "Only PDF files can be uploaded here.",
        });
        continue;
      }
      const buffer = Buffer.from(await file.arrayBuffer());

      let parts: { name: string; bytes: Buffer }[] = [{ name: file.name, bytes: buffer }];
      if (pagesPerTest !== null) {
        let split: ReturnType<typeof splitPdf>;
        try {
          split = splitPdf(buffer, pagesPerTest);
        } catch (err) {
          failed.push({
            filename: file.name,
            error: `Could not split it into tests — it may be corrupt or not a valid PDF (${(err as Error).message}).`,
          });
          continue;
        }
        // A file no longer than one test is uploaded as it is, under its own name.
        if (split.parts.length > 1) {
          parts = split.parts.map((p, i) => ({
            name: splitPartName(file.name, i, split.parts.length, p.range),
            bytes: p.bytes,
          }));
          const note = unevenSplitNote(file.name, split.pageCount, pagesPerTest, parts[parts.length - 1].name);
          if (note) notes.push(note);
        }
      }

      for (const part of parts) {
        const result = await processUploadedPdf(assessmentId, part.name, part.bytes);
        if (result.ok) {
          uploaded += 1;
        } else {
          failed.push({ filename: result.filename, error: result.error });
        }
      }
    }
  }

  if (uploaded > 0) {
    recomputePageCountWarnings(assessmentId);
  }

  const redirectUrl = new URL(`/assessments/${assessmentId}/submissions`, request.url);
  redirectUrl.searchParams.set("uploaded", String(uploaded));
  if (pagesPerTest !== null && pagesPerTest !== "invalid" && uploaded > 0) {
    redirectUrl.searchParams.set("split", String(pagesPerTest));
  }
  if (failed.length > 0) {
    redirectUrl.searchParams.set("failed", JSON.stringify(failed));
  }
  if (notes.length > 0) {
    redirectUrl.searchParams.set("notes", JSON.stringify(notes));
  }

  return NextResponse.redirect(redirectUrl, 303);
}

/**
 * Project mode: every file names its student ("Tavi Brenlow - report.docx"). Files
 * are grouped by student; each student's files are added to their submission, or
 * become a new one. A file whose name matches no student, or two, goes to the one
 * student the rest of the batch belongs to; when the batch is several students',
 * it is reported and left out, to be added from that student's row instead.
 */
async function uploadByStudentName(request: Request, assessmentId: number, files: File[]) {
  const assessment = getAssessment(assessmentId);
  const failed: { filename: string; error: string }[] = [];
  let uploaded = 0;
  if (!assessment) {
    return NextResponse.json({ error: "Assessment not found." }, { status: 404 });
  }
  const students = listStudents(assessment.class_id ?? undefined);
  const groups = new Map<number, IncomingFile[]>();
  const nameless: IncomingFile[] = [];
  for (const file of files) {
    if (!isSubmissionFile(file.name)) {
      failed.push({ filename: file.name, error: SUBMISSION_FILE_TYPES_MESSAGE });
      continue;
    }
    const incoming = { name: file.name, bytes: Buffer.from(await file.arrayBuffer()) };
    const student = studentForFileName(file.name, students);
    if (!student) {
      nameless.push(incoming);
      continue;
    }
    groups.set(student.id, [...(groups.get(student.id) ?? []), incoming]);
  }
  // One student's files uploaded together ("cashflow.xlsx" beside "[Sorrel …] memo.docx"):
  // when every file that names someone names the same student, the rest are theirs too.
  const notes: string[] = [];
  const [onlyStudent] = groups.size === 1 ? [...groups.keys()] : [];
  if (onlyStudent !== undefined && nameless.length > 0) {
    groups.get(onlyStudent)!.push(...nameless);
    const who = students.find((st) => st.id === onlyStudent)?.name ?? "that student";
    notes.push(
      `${nameless.length} file${nameless.length === 1 ? "" : "s"} without a name (${nameless.map((f) => f.name).join(", ")}) went to ${who}, since every other file in the batch is theirs.`
    );
  } else {
    for (const f of nameless) {
      failed.push({
        filename: f.name,
        error:
          groups.size === 0
            ? "No single student's name found in the file name: add it from that student's row below."
            : "No single student's name found in the file name, and the batch has more than one student's files: add it from that student's row below.",
      });
    }
  }

  const existing = listSubmissions(assessmentId);
  for (const [studentId, group] of groups) {
    const current = existing.find((s) => s.student_id === studentId && s.status !== "absent");
    const result = current
      ? await attachFilesToSubmission(current.id, group)
      : await createSubmissionFromFiles(assessmentId, studentId, group);
    uploaded += result.added.length;
    failed.push(...result.failed);
  }

  const redirectUrl = new URL(`/assessments/${assessmentId}/submissions`, request.url);
  redirectUrl.searchParams.set("uploaded", String(uploaded));
  if (failed.length > 0) redirectUrl.searchParams.set("failed", JSON.stringify(failed));
  if (notes.length > 0) redirectUrl.searchParams.set("notes", JSON.stringify(notes));
  // One student's batch: land on their row.
  if (onlyStudent !== undefined) {
    const sub = listSubmissions(assessmentId).find((x) => x.student_id === onlyStudent && x.status !== "absent");
    if (sub) {
      redirectUrl.hash = `submission-${sub.id}`;
      if (failed.length > 0) redirectUrl.searchParams.set("failedFor", String(sub.id));
    }
  }
  return NextResponse.redirect(redirectUrl, 303);
}
