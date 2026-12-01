"use server";

import { PREVIEW_DIR, previewOn } from "@/lib/db/preview";
import fs from "node:fs";
import path from "node:path";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { getAssessment, getClass, listRubricDescriptors, saveRubricDescriptors } from "@/lib/db/queries";
import { guideDescriptorsFor } from "@/lib/guides/descriptors";
import { syncAssessmentStatus } from "@/lib/assessment/completeness";
import { getSubject } from "@/lib/profiles/subjects";
import { readSubjectGuide } from "@/lib/guides/read";
import { bandParts, joinBand, type GuideContent } from "@/lib/guides/extract";
import {
  confirmSubjectGuide,
  deleteSubjectGuide,
  getSubjectGuide,
  getSubjectGuideById,
  guideYear,
  saveSubjectGuideDraft,
} from "@/lib/guides/store";

export type GuideUploadState = { error: string | null };

// Named by subject, not by id, so the preview keeps its own folder rather than overwriting the real copy.
const guidesDir = () => (previewOn() ? path.join(PREVIEW_DIR, "guides") : path.join(process.cwd(), "data", "guides"));

/** Uploads a class's subject guide, has it read, and opens what was found for checking. */
export async function uploadGuideAction(
  classId: number,
  _prev: GuideUploadState,
  formData: FormData
): Promise<GuideUploadState> {
  const cls = getClass(classId);
  const subject = getSubject(cls?.subject);
  if (!cls || !subject) return { error: "Set the class's subject first (Classes, then Edit)." };
  const file = formData.get("guide");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose the guide's PDF first." };
  if (!/\.pdf$/i.test(file.name)) return { error: "The guide has to be a PDF." };

  const bytes = new Uint8Array(await file.arrayBuffer());
  const year = guideYear(subject.programme);
  let guideId: number;
  try {
    const { content } = await readSubjectGuide({ subject: subject.key, bytes });
    fs.mkdirSync(guidesDir(), { recursive: true });
    fs.writeFileSync(path.join(guidesDir(), `${subject.key}-${year}.pdf`), bytes);
    guideId = saveSubjectGuideDraft({ subject: subject.key, year, file_name: file.name, content }).id;
  } catch (err) {
    return { error: (err as Error).message };
  }
  revalidatePath(`/classes/${classId}`);
  redirect(`/guides/${guideId}`);
}

/** Saves the criteria as the teacher left them on the checking page, and marks them confirmed. */
export async function confirmGuideAction(guideId: number, formData: FormData): Promise<void> {
  const guide = getSubjectGuideById(guideId);
  if (!guide) return;
  const content: GuideContent = {
    title: String(formData.get("title") ?? guide.content.title).trim(),
    edition: String(formData.get("edition") ?? guide.content.edition).trim(),
    criteria: guide.content.criteria.map((c, i) => ({
      ...c,
      name: String(formData.get(`c${i}_name`) ?? c.name).trim() || c.name,
      bands: c.bands.map((b, j) => {
        // Each strand of a band is its own box on the checking page.
        const { stem, parts } = bandParts(b);
        // A box left empty takes that strand out of the band: some strands only
        // begin at the higher levels, and a misread filler is removed this way.
        const edited = parts
          .map((part, k) => ({
            strand: part.strand,
            text: String(formData.get(`c${i}_b${j}_p${k}`) ?? part.text).trim(),
          }))
          .filter((part) => part.text !== "");
        return { levels: b.levels, descriptor: joinBand(stem, edited), parts: edited };
      }),
    })),
  };
  confirmSubjectGuide(guideId, content);
  revalidatePath("/classes", "layout");
  // Back to the same page with a marker, so it can say the save happened.
  redirect(`/guides/${guideId}?saved=${Date.now()}`);
}

/** Throws away what was read, to upload the guide again. */
export async function discardGuideAction(guideId: number): Promise<void> {
  deleteSubjectGuide(guideId);
  revalidatePath("/classes", "layout");
  redirect("/classes");
}


/**
 * Fills one criterion's rubric rows on an assessment from the class's confirmed
 * guide: the general descriptors, one row per strand per band, for the teacher to
 * adapt to the task. Only into an empty criterion — rows already there carry
 * students' ticks and are never replaced from here.
 */
export async function fillDescriptorsFromGuideAction(assessmentId: number, criterion: string): Promise<void> {
  const assessment = getAssessment(assessmentId);
  if (!assessment || assessment.class_id === null) return;
  const subject = getSubject(getClass(assessment.class_id)?.subject);
  if (!subject) return;
  const guide = getSubjectGuide(subject.key, guideYear(subject.programme));
  if (!guide || guide.status !== "confirmed") return;
  if (listRubricDescriptors(assessmentId, criterion).length > 0) return;
  const rows = guideDescriptorsFor(guide.content, criterion);
  if (rows.length === 0) return;
  saveRubricDescriptors(
    assessmentId,
    criterion,
    rows.map((r) => ({ id: null, band: r.band, strand: r.strand, position: r.position, text: r.text, student_text: null }))
  );
  syncAssessmentStatus(assessmentId);
  revalidatePath(`/assessments/${assessmentId}`, "layout");
}
