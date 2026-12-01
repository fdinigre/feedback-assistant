import { listClasses } from "@/lib/db/queries";
import { classGuideState } from "@/lib/guides/class-ready";
import { NewAssessmentForm } from "./_components/NewAssessmentForm";

// Reads the database on every request: this list must never be served from a
// static render, or a class or assessment added later would not show up.
export const dynamic = "force-dynamic";

export default function NewAssessmentPage() {
  const classes = listClasses();
  // A class whose subject guide is not yet read and checked has no criteria to mark on.
  const needsGuide = classes.filter((c) => classGuideState(c).needed).map((c) => c.id);
  return <NewAssessmentForm classes={classes} needsGuide={needsGuide} />;
}
