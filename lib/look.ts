/**
 * The trial of the navy-and-teal look. It is a cookie, not a setting in the
 * database: it belongs to this browser, it is off unless someone turns it on in
 * Settings, and turning it off puts every screen back exactly as it was.
 */
export const LOOK_COOKIE = "look";

export function isNewLook(value: string | undefined): boolean {
  return value === "new";
}

/** A button in the new look's header, beside the page title. */
export const LOOK_PILL =
  "rounded-full border-[1.5px] border-blue-400 bg-blue-600 px-4 py-2 text-sm font-bold text-white hover:bg-blue-500";
/** The one button in the header that is the thing to do next. */
export const LOOK_PILL_PRIMARY =
  "rounded-full border-[1.5px] border-emerald-500 bg-emerald-500 px-4 py-2 text-sm font-bold text-blue-950 hover:bg-emerald-400";
