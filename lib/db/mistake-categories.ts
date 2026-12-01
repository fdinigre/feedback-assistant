import "server-only";

import { builtInLibraryApplies } from "@/lib/db/builtin-gate";
import { getDb } from "@/lib/db/index";
import { MECHANISMS, type ErrorMechanism } from "@/lib/errors/taxonomy";

/**
 * The kinds of mistake this teacher sorts lost marks into. Each teacher has her
 * own list: the built-in one (lib/errors/taxonomy.ts) came out of one teacher's
 * marking and is given only to her database. Anyone else starts with none and
 * writes her own, or has the AI suggest some from the marking on file.
 *
 * Ids are stored on every tag, so an id never changes once it exists.
 */

export type MistakeCategory = ErrorMechanism & { status: "active" | "suggested" };

type Row = {
  id: string;
  name: string;
  about: "maths" | "question";
  definition: string;
  not_this: string;
  status: "active" | "suggested";
};

const SEEDED = "mistake_categories_seeded";

function db() {
  const instance = getDb();
  instance.exec(`
    CREATE TABLE IF NOT EXISTS mistake_categories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      about TEXT NOT NULL DEFAULT 'maths' CHECK (about IN ('maths', 'question')),
      definition TEXT NOT NULL DEFAULT '',
      not_this TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'suggested')),
      position INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
  if (!instance.prepare("SELECT 1 FROM app_settings WHERE key = ?").get(SEEDED)) {
    if (builtInLibraryApplies(instance)) {
      const insert = instance.prepare(
        "INSERT OR IGNORE INTO mistake_categories (id, name, about, definition, not_this, status, position) VALUES (?, ?, ?, ?, ?, 'active', ?)"
      );
      MECHANISMS.forEach((m, i) => insert.run(m.id, m.name, m.about, m.definition, m.notThis, i));
    }
    instance.prepare("INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, '1')").run(SEEDED);
  }
  return instance;
}

function fromRow(r: Row): MistakeCategory {
  return { id: r.id, name: r.name, about: r.about, definition: r.definition, notThis: r.not_this, status: r.status };
}

export function listMistakeCategories(status: "active" | "suggested" = "active"): MistakeCategory[] {
  return (
    db()
      .prepare("SELECT * FROM mistake_categories WHERE status = ? ORDER BY position, created_at, id")
      .all(status) as Row[]
  ).map(fromRow);
}

/**
 * For showing tags already on file: the teacher's categories, then any built-in
 * one a tag may still carry. A tag is only ever written with an id from her own
 * list, so the built-in names never show for anyone who was not given them.
 */
export function mistakeCategoryDefs(): ErrorMechanism[] {
  const own = listMistakeCategories();
  const ids = new Set(own.map((c) => c.id));
  return [...own, ...MECHANISMS.filter((m) => !ids.has(m.id))];
}

export function isMistakeCategoryId(value: unknown): value is string {
  return typeof value === "string" && listMistakeCategories().some((c) => c.id === value);
}

/** The list as the classifier sees it. */
export function mistakeCategoryPromptBlock(): string {
  const list = listMistakeCategories();
  if (list.length === 0) {
    return `  (none: this teacher has not set up kinds of mistake. Return an empty "tags" list for every question.)`;
  }
  return list
    .map((m) => `  ${m.id}\n    ${m.name}\n    ${m.definition}\n    NOT THIS: ${m.notThis}`)
    .join("\n\n");
}

function slug(name: string): string {
  const base =
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 40) || "category";
  const taken = new Set(
    (db().prepare("SELECT id FROM mistake_categories").all() as { id: string }[]).map((r) => r.id)
  );
  let id = base;
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
  return id;
}

export type MistakeCategoryInput = {
  name: string;
  about: "maths" | "question";
  definition: string;
  notThis: string;
};

export function addMistakeCategory(input: MistakeCategoryInput, status: "active" | "suggested" = "active"): string {
  const id = slug(input.name);
  const position =
    (db().prepare("SELECT COALESCE(MAX(position), -1) + 1 AS p FROM mistake_categories").get() as { p: number }).p;
  db()
    .prepare(
      "INSERT INTO mistake_categories (id, name, about, definition, not_this, status, position) VALUES (?, ?, ?, ?, ?, ?, ?)"
    )
    .run(id, input.name, input.about, input.definition, input.notThis, status, position);
  return id;
}

/** Rewords a category (and approves a suggested one). The id, and so every tag on it, stays. */
export function updateMistakeCategory(id: string, input: MistakeCategoryInput): void {
  db()
    .prepare(
      "UPDATE mistake_categories SET name = ?, about = ?, definition = ?, not_this = ?, status = 'active' WHERE id = ?"
    )
    .run(input.name, input.about, input.definition, input.notThis, id);
}

/** Removes the category and the tags filed under it. */
export function deleteMistakeCategory(id: string): void {
  const instance = db();
  instance.transaction(() => {
    instance.prepare("DELETE FROM question_error_tags WHERE mechanism = ?").run(id);
    instance.prepare("DELETE FROM mistake_categories WHERE id = ?").run(id);
  })();
}
