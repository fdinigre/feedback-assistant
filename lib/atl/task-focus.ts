import "server-only";
import { getAppSetting, setAppSetting } from "@/lib/db/queries";
import { isAtlCluster, type AtlTaskFocus } from "@/lib/atl/rubric";

// The ATL skill a task foregrounds, chosen by the teacher at setup. Every student's
// report on the task then speaks to the same skill, which is what makes the class
// comparable and builds the evidence for a touchpoint.

const key = (assessmentId: number) => `atl_focus:${assessmentId}`;

export function getAtlTaskFocus(assessmentId: number): AtlTaskFocus | null {
  const raw = getAppSetting(key(assessmentId));
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { cluster?: unknown; where?: unknown };
    return isAtlCluster(v.cluster) ? { cluster: v.cluster, where: String(v.where ?? "") } : null;
  } catch {
    return null;
  }
}

export function setAtlTaskFocus(assessmentId: number, focus: AtlTaskFocus | null): void {
  setAppSetting(key(assessmentId), focus ? JSON.stringify(focus) : "");
}
