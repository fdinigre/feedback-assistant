import type Database from "better-sqlite3";

/**
 * Whether this database gets the built-in learning-target library. Decided once,
 * the first time it is asked, and remembered in app_settings: a database that
 * already holds classes is the original teacher's and keeps the library; a brand
 * new one — another teacher's first run — does not get it.
 */
export function builtInLibraryApplies(instance: Database.Database): boolean {
  const KEY = "builtin_target_library";
  const hasSettings = instance.prepare("PRAGMA table_info(app_settings)").all().length > 0;
  if (!hasSettings) return true;
  const row = instance.prepare("SELECT value FROM app_settings WHERE key = ?").get(KEY) as
    | { value: string }
    | undefined;
  if (row) return row.value === "on";
  const classes = instance.prepare("PRAGMA table_info(classes)").all().length > 0
    ? (instance.prepare("SELECT COUNT(*) AS n FROM classes").get() as { n: number }).n
    : 0;
  const on = classes > 0;
  instance.prepare("INSERT INTO app_settings (key, value) VALUES (?, ?)").run(KEY, on ? "on" : "off");
  return on;
}
