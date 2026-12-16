/**
 * The navy-and-teal look. It is a cookie, not a setting in the database: it
 * belongs to this browser. It is the standard look: a browser that has never
 * chosen gets it, and only one that switched back in Settings ("classic") keeps
 * the usual look. Switching back puts every screen back exactly as it was.
 */
export const LOOK_COOKIE = "look";

export function isNewLook(value: string | undefined): boolean {
  return value !== "classic";
}
/** A button in the new look's header, beside the page title. */
export const LOOK_PILL =
  "rounded-full border-[1.5px] border-blue-400 bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-500";
/** The one button in the header that is the thing to do next. */
export const LOOK_PILL_PRIMARY =
  "rounded-full border-[1.5px] border-emerald-500 bg-emerald-500 px-4 py-2 text-sm font-bold text-blue-950 hover:bg-emerald-400";
