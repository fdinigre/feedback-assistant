import fs from "node:fs";
import path from "node:path";
import type Database from "better-sqlite3";

/**
 * "Preview as a new teacher": while it is on, the app opens a second, empty
 * database (data/preview/app.db) instead of data/app.db, so the first-run
 * experience can be seen without touching or deleting anything. The switch is a
 * file (data/preview-mode), not a setting, because the settings live in the very
 * database that is being swapped.
 */
const DATA_DIR = path.join(/* turbopackIgnore: true */ process.cwd(), "data");
export const PREVIEW_FLAG = path.join(DATA_DIR, "preview-mode");
export const PREVIEW_DIR = path.join(DATA_DIR, "preview");
export const PREVIEW_DB = path.join(PREVIEW_DIR, "app.db");

/**
 * Uploaded files are kept under data/ by id (data/papers/<assessmentId>/ …). The
 * preview's ids start here, so nothing made in the preview lands on, or
 * overwrites, a file of the real data.
 */
export const PREVIEW_ID_START = 1_000_000;

/** Never on in the checks, which always run on a throwaway database of their own. */
export function previewOn(): boolean {
  if (process.env.VITEST || process.env.MFA_DB_PATH) return false;
  return fs.existsSync(PREVIEW_FLAG);
}

export function setPreview(on: boolean): void {
  if (on) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(PREVIEW_FLAG, "The app is showing the empty preview database (data/preview/app.db).\n");
  } else if (fs.existsSync(PREVIEW_FLAG)) {
    fs.unlinkSync(PREVIEW_FLAG);
  }
}

/** Starts every id-numbered table of a database at PREVIEW_ID_START. */
export function offsetIds(instance: Database.Database): void {
  const tables = instance
    .prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND sql LIKE '%AUTOINCREMENT%'")
    .all() as { name: string }[];
  if (tables.length === 0) return;
  const get = instance.prepare("SELECT seq FROM sqlite_sequence WHERE name = ?");
  const insert = instance.prepare("INSERT INTO sqlite_sequence (name, seq) VALUES (?, ?)");
  const update = instance.prepare("UPDATE sqlite_sequence SET seq = ? WHERE name = ? AND seq < ?");
  instance.transaction(() => {
    for (const { name } of tables) {
      if (get.get(name)) update.run(PREVIEW_ID_START, name, PREVIEW_ID_START);
      else insert.run(name, PREVIEW_ID_START);
    }
  })();
}

/** Whether a name under data/ belongs to something made in the preview (an id at or above the start). */
export function isPreviewEntry(name: string): boolean {
  const m = name.match(/^(\d+)(\.|$)/);
  return !!m && Number(m[1]) >= PREVIEW_ID_START;
}

/**
 * Empties the preview: its database and every file it put under data/. Only
 * while the preview is off, so the database is not open.
 */
export function clearPreview(): number {
  let removed = 0;
  if (fs.existsSync(PREVIEW_DIR)) {
    fs.rmSync(PREVIEW_DIR, { recursive: true, force: true });
    removed++;
  }
  if (!fs.existsSync(DATA_DIR)) return removed;
  for (const sub of fs.readdirSync(DATA_DIR, { withFileTypes: true })) {
    if (!sub.isDirectory() || sub.name === "preview" || sub.name === "ai-log") continue;
    const dir = path.join(DATA_DIR, sub.name);
    for (const entry of fs.readdirSync(dir)) {
      if (!isPreviewEntry(entry)) continue;
      fs.rmSync(path.join(dir, entry), { recursive: true, force: true });
      removed++;
    }
  }
  return removed;
}
