import "server-only";

import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { builtInLibraryApplies } from "@/lib/db/builtin-gate";
import { offsetIds, PREVIEW_DB, previewOn } from "@/lib/db/preview";
import { REPORT_STRUCTURE } from "@/lib/style/examples";
import { omitCrossedOut } from "@/lib/submissions/transcript-edits";
import {
  QUESTION_OVERRIDES,
  RETIRED_TARGETS,
  SPLIT_TARGETS,
  TARGET_LIBRARY,
} from "@/lib/learning-targets/library";
import type { TranscriptQuestion } from "@/lib/types";

const DATA_DIR = path.join(process.cwd(), "data");
// The automated checks run against a throwaway database of their own. They set
// MFA_DB_PATH, and refuse to start without it, so they can never open — let
// alone write to — the real one.
if (process.env.VITEST && !process.env.MFA_DB_PATH) {
  throw new Error("Tests must set MFA_DB_PATH; refusing to open the real database.");
}
const DB_PATH = process.env.MFA_DB_PATH || path.join(DATA_DIR, "app.db");

/** The database to open now: the real one, or the empty preview while "Preview as a new teacher" is on. */
function currentDbPath(): string {
  return previewOn() ? PREVIEW_DB : DB_PATH;
}
const SCHEMA_PATH = path.join(process.cwd(), "lib", "db", "schema.sql");

let db: Database.Database | undefined;

function seedStyleExamples(instance: Database.Database) {
  const countRow = instance
    .prepare("SELECT COUNT(*) as count FROM style_examples WHERE kind = 'report'")
    .get() as { count: number };
  if (countRow.count > 0) return;
  instance.prepare("INSERT INTO style_examples (kind, content) VALUES ('report', ?)").run(REPORT_STRUCTURE);
}

/**
 * external_data.source used to carry a CHECK(source IN ('MAP','CAT4')) constraint.
 * SQLite has no ALTER TABLE ... DROP CONSTRAINT, so on any startup where the
 * live table still has that CHECK, rebuild it without the constraint,
 * preserving every row. Idempotent: once migrated, sqlite_master.sql for the
 * table no longer contains "CHECK" and this is a no-op on subsequent starts.
 */
function migrateExternalDataCheck(instance: Database.Database): void {
  const row = instance
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'external_data'")
    .get() as { sql: string } | undefined;

  if (!row || !row.sql.includes("CHECK")) return; // not created yet, or already migrated

  const rebuild = instance.transaction(() => {
    instance.exec(`
      CREATE TABLE external_data_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        student_id INTEGER NOT NULL REFERENCES students(id),
        source TEXT NOT NULL,
        data TEXT NOT NULL, -- JSON
        imported_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO external_data_new (id, student_id, source, data, imported_at)
        SELECT id, student_id, source, data, imported_at FROM external_data;
      DROP TABLE external_data;
      ALTER TABLE external_data_new RENAME TO external_data;
    `);
  });
  rebuild();
}

/**
 * classes gained `programme` and `dp_year` for IBDP support, and the `grade`
 * CHECK widened from (9,10) to (9,10,11,12) (DP Year 1 = 11, Year 2 = 12).
 * Rebuild preserves every row, defaulting programme to 'MYP' and dp_year to
 * NULL for pre-existing rows. Idempotent: skipped once the live table
 * already has a `programme` column.
 */
function migrateClassesForDp(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(classes)").all() as { name: string }[];
  if (columns.length === 0 || columns.some((c) => c.name === "programme")) return;

  const rebuild = instance.transaction(() => {
    instance.exec(`
      CREATE TABLE classes_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        grade INTEGER NOT NULL CHECK (grade IN (9, 10, 11, 12)),
        programme TEXT NOT NULL DEFAULT 'MYP' CHECK (programme IN ('MYP', 'DP')),
        dp_year INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO classes_new (id, name, grade, created_at)
        SELECT id, name, grade, created_at FROM classes;
      DROP TABLE classes;
      ALTER TABLE classes_new RENAME TO classes;
    `);
  });
  rebuild();
}

/**
 * learning_targets: grade CHECK widened from (9,10) to (9,10,11,12) so DP
 * grades 11/12 can share the same catalog table. Rebuild preserves every
 * row. Idempotent: skipped once the live CHECK already allows 11 and 12.
 */
function migrateLearningTargetsGradeCheck(instance: Database.Database): void {
  const row = instance
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'learning_targets'")
    .get() as { sql: string } | undefined;

  if (!row || row.sql.includes("11, 12")) return; // not created yet, or already migrated

  const rebuild = instance.transaction(() => {
    instance.exec(`
      CREATE TABLE learning_targets_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        grade INTEGER NOT NULL CHECK (grade IN (9, 10, 11, 12)),
        name TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (grade, name)
      );
      INSERT INTO learning_targets_new (id, grade, name, created_at)
        SELECT id, grade, name, created_at FROM learning_targets;
      DROP TABLE learning_targets;
      ALTER TABLE learning_targets_new RENAME TO learning_targets;
    `);
  });
  rebuild();
}

/**
 * assessments gained programme/assessment_type/boundaries/paper_file/
 * markscheme_file/cover_targets (IBDP support), and the `grade` CHECK
 * widened from (9,10) to (9,10,11,12). Rebuild preserves every row,
 * defaulting programme to 'MYP' and leaving the new columns NULL for
 * pre-existing rows. Idempotent: skipped once the live table already has a
 * `programme` column.
 */
function migrateAssessmentsForDp(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(assessments)").all() as { name: string }[];
  if (columns.length === 0 || columns.some((c) => c.name === "programme")) return;

  const rebuild = instance.transaction(() => {
    instance.exec(`
      CREATE TABLE assessments_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        grade INTEGER NOT NULL CHECK (grade IN (9, 10, 11, 12)),
        criteria TEXT NOT NULL,
        date TEXT,
        name_mask TEXT,
        status TEXT NOT NULL DEFAULT 'setup',
        programme TEXT NOT NULL DEFAULT 'MYP',
        assessment_type TEXT,
        boundaries TEXT,
        paper_file TEXT,
        markscheme_file TEXT,
        cover_targets TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO assessments_new (id, title, grade, criteria, date, name_mask, status, created_at)
        SELECT id, title, grade, criteria, date, name_mask, status, created_at FROM assessments;
      DROP TABLE assessments;
      ALTER TABLE assessments_new RENAME TO assessments;
    `);
  });
  rebuild();
}

/**
 * questions gained `dp_scheme` (IBDP mark scheme, JSON), and `level_band`
 * became nullable (NULL for DP questions, which have no MYP level band) with
 * its CHECK adjusted to allow NULL. Rebuild preserves every row. Idempotent:
 * skipped once the live table already has a `dp_scheme` column.
 */
/**
 * "We looked and found nothing" is not the same as "we never looked", and the
 * tags table alone cannot tell them apart: a paper whose mistakes matched no
 * mechanism leaves no rows and would be re-classified for ever.
 */
function migrateSubmissionsForErrorScan(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(submissions)").all() as { name: string }[];
  if (columns.length === 0 || columns.some((c) => c.name === "error_tags_scanned_at")) return;
  instance.exec("ALTER TABLE submissions ADD COLUMN error_tags_scanned_at TEXT");
}

/** The skills pass has its own marker: papers tagged for mechanisms before it existed still need it. */
function migrateSubmissionsForSkillScan(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(submissions)").all() as { name: string }[];
  if (columns.length === 0 || columns.some((c) => c.name === "skill_tags_scanned_at")) return;
  instance.exec("ALTER TABLE submissions ADD COLUMN skill_tags_scanned_at TEXT");
}

/** The teacher's own marking of a draft, and the comparison with the tool's feedback. */
function migrateIaExplorationsForCalibration(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(ia_explorations)").all() as { name: string }[];
  if (columns.length === 0) return;
  if (!columns.some((c) => c.name === "teacher_marking")) instance.exec("ALTER TABLE ia_explorations ADD COLUMN teacher_marking TEXT");
  if (!columns.some((c) => c.name === "calibration_review")) instance.exec("ALTER TABLE ia_explorations ADD COLUMN calibration_review TEXT");
}

function migrateQuestionsForDp(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(questions)").all() as { name: string }[];
  if (columns.length === 0 || columns.some((c) => c.name === "dp_scheme")) return;

  const rebuild = instance.transaction(() => {
    instance.exec(`
      CREATE TABLE questions_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        assessment_id INTEGER NOT NULL REFERENCES assessments(id),
        number TEXT NOT NULL,
        max_points REAL NOT NULL,
        level_band TEXT CHECK (level_band IS NULL OR level_band IN ('1-2', '3-4', '5-6', '7-8')),
        learning_target_id INTEGER REFERENCES learning_targets(id),
        dp_scheme TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO questions_new (id, assessment_id, number, max_points, level_band, learning_target_id, created_at)
        SELECT id, assessment_id, number, max_points, level_band, learning_target_id, created_at FROM questions;
      DROP TABLE questions;
      ALTER TABLE questions_new RENAME TO questions;
    `);
  });
  rebuild();
}


/**
 * assessments gained `class_id`: an assessment now belongs to one class rather
 * than to a whole grade. Adds the nullable column and backfills it for existing
 * rows, preferring hard evidence over guesswork:
 *   1. the class whose students actually submitted work for the assessment;
 *   2. failing that, the only class matching its grade + programme;
 *   3. otherwise NULL, which callers treat as the old grade-wide behaviour.
 *
 * Where a class is resolved, this also removes the placeholder "absent" rows
 * created for students of *other* classes in the same grade — the bug this
 * column fixes. Only rows with no scan and no marking attached are touched, so
 * nothing that holds work can be lost. Idempotent: skipped once the column exists.
 */
function migrateAssessmentsForClassScope(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(assessments)").all() as { name: string }[];
  if (columns.length === 0 || columns.some((c) => c.name === "class_id")) return;

  const run = instance.transaction(() => {
    instance.exec("ALTER TABLE assessments ADD COLUMN class_id INTEGER REFERENCES classes(id)");

    const assessments = instance
      .prepare("SELECT id, grade, programme FROM assessments")
      .all() as { id: number; grade: number; programme: string }[];

    const classesWithWork = instance.prepare(
      `SELECT s.class_id AS class_id, COUNT(*) AS n
         FROM submissions sub
         JOIN students s ON sub.student_id = s.id
        WHERE sub.assessment_id = ? AND sub.status != 'absent'
        GROUP BY s.class_id
        ORDER BY n DESC`
    );
    const classesForGrade = instance.prepare(
      "SELECT id FROM classes WHERE grade = ? AND programme = ?"
    );
    const setClass = instance.prepare("UPDATE assessments SET class_id = ? WHERE id = ?");
    const dropStrayAbsences = instance.prepare(
      `DELETE FROM submissions
        WHERE assessment_id = ?
          AND status = 'absent'
          AND (pdf_path IS NULL OR pdf_path = '')
          AND student_id IN (SELECT id FROM students WHERE class_id != ?)
          AND id NOT IN (SELECT submission_id FROM transcripts)
          AND id NOT IN (SELECT submission_id FROM gradings)
          AND id NOT IN (SELECT submission_id FROM reports)
          AND id NOT IN (SELECT submission_id FROM criterion_levels)
          AND id NOT IN (SELECT submission_id FROM dp_results)`
    );

    for (const a of assessments) {
      const withWork = classesWithWork.all(a.id) as { class_id: number | null; n: number }[];
      let classId = withWork.find((r) => r.class_id !== null)?.class_id ?? null;

      if (classId === null) {
        const candidates = classesForGrade.all(a.grade, a.programme) as { id: number }[];
        if (candidates.length === 1) classId = candidates[0].id;
      }
      if (classId === null) continue;

      setClass.run(classId, a.id);
      dropStrayAbsences.run(a.id, classId);
    }
  });
  run();
}


/**
 * paper_file / markscheme_file used to hold absolute paths built from
 * process.cwd() at upload time. Moving or copying the project folder left every
 * row pointing at a directory that no longer exists, and the markscheme parse
 * failed with "file not found on disk" even though the file was still sitting
 * in data/. Rewrites those rows to project-relative paths.
 *
 * Only rewrites a path that actually contains a "data/" segment, and only when
 * the file is found at the rewritten location, so a row pointing somewhere
 * genuinely unexpected is left alone for a human to look at.
 */
function migrateAssessmentFilePaths(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(assessments)").all() as { name: string }[];
  if (!columns.some((c) => c.name === "paper_file")) return;

  const rows = instance
    .prepare(
      `SELECT id, paper_file, markscheme_file FROM assessments
        WHERE paper_file LIKE '/%' OR markscheme_file LIKE '/%'`
    )
    .all() as { id: number; paper_file: string | null; markscheme_file: string | null }[];
  if (rows.length === 0) return;

  const toRelative = (stored: string | null): string | null => {
    if (!stored || !stored.startsWith("/")) return stored;
    const index = stored.lastIndexOf("/data/");
    if (index === -1) return stored;
    const relative = stored.slice(index + 1);
    return fs.existsSync(path.join(process.cwd(), relative)) ? relative : stored;
  };

  const update = instance.prepare(
    "UPDATE assessments SET paper_file = ?, markscheme_file = ? WHERE id = ?"
  );
  const run = instance.transaction(() => {
    for (const row of rows) {
      const paper = toRelative(row.paper_file);
      const markscheme = toRelative(row.markscheme_file);
      if (paper !== row.paper_file || markscheme !== row.markscheme_file) {
        update.run(paper, markscheme, row.id);
      }
    }
  });
  run();
}

/**
 * sheet_marks first shipped without app_points/resolution (a settled difference
 * was simply deleted). Add them where the table predates the kept comparison.
 */
function migrateSheetMarksForKeptComparison(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(sheet_marks)").all() as { name: string }[];
  const names = new Set(columns.map((c) => c.name));
  if (!names.has("app_points")) {
    instance.exec("ALTER TABLE sheet_marks ADD COLUMN app_points REAL");
  }
  if (!names.has("resolution")) {
    instance.exec(
      "ALTER TABLE sheet_marks ADD COLUMN resolution TEXT CHECK (resolution IS NULL OR resolution IN ('mine', 'app'))"
    );
  }
}

/**
 * sheet_marks gained `part`, so a DP marks sheet can mark one part of a question
 * (Q1a) as well as a whole one. The UNIQUE key has to take it in, and SQLite
 * cannot change a constraint in place, so the table is rebuilt with every row
 * kept as a whole-question mark (part ''). Idempotent: skipped once the column
 * exists. Runs after the kept-comparison columns were added.
 */
function migrateSheetMarksForParts(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(sheet_marks)").all() as { name: string }[];
  if (columns.length === 0 || columns.some((c) => c.name === "part")) return;
  instance.transaction(() => {
    instance.exec(`
      CREATE TABLE sheet_marks_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
        question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
        part TEXT NOT NULL DEFAULT '',
        points REAL NOT NULL,
        from_blank INTEGER NOT NULL DEFAULT 0,
        app_points REAL,
        resolution TEXT CHECK (resolution IS NULL OR resolution IN ('mine', 'app')),
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE (submission_id, question_id, part)
      );
      INSERT INTO sheet_marks_new
        (id, submission_id, question_id, part, points, from_blank, app_points, resolution, created_at)
        SELECT id, submission_id, question_id, '', points, from_blank, app_points, resolution, created_at
          FROM sheet_marks;
      DROP TABLE sheet_marks;
      ALTER TABLE sheet_marks_new RENAME TO sheet_marks;
    `);
  })();
}

/**
 * Financial Math (v2): classes carry a course, students a modified flag, and
 * questions a variant. Plain ADD COLUMNs, so no table rebuild is needed.
 */
/**
 * External data gained a `period`, so a source can hold more than one record —
 * prior grades for semester 1 and semester 2 side by side rather than the second
 * import overwriting the first. A plain ADD COLUMN: existing rows keep NULL,
 * which still means "the one current record for this source".
 * Idempotent: skipped once the column exists.
 */
function migrateExternalDataPeriod(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(external_data)").all() as { name: string }[];
  if (columns.some((c) => c.name === "period")) return;
  instance.exec("ALTER TABLE external_data ADD COLUMN period TEXT");
}

/**
 * The course became free text (the teacher's own words, for both programmes)
 * instead of one hard-coded marker. The old marker becomes its name, and a DP
 * class, which was always labelled AI SL before a course could be typed, keeps
 * that label. Runs once, recorded in app_settings: a DP class left without a
 * course afterwards is the teacher's choice, not something to fill in again.
 */
function migrateCourseToFreeText(instance: Database.Database): void {
  const KEY = "migration:course-free-text";
  if (instance.prepare("SELECT 1 FROM app_settings WHERE key = ?").get(KEY)) return;
  instance.transaction(() => {
    instance.exec("UPDATE classes SET course = 'Financial Math' WHERE course = 'financial_math'");
    instance.exec("UPDATE classes SET course = 'AI SL' WHERE programme = 'DP' AND course IS NULL");
    instance.prepare("INSERT INTO app_settings (key, value) VALUES (?, 'done')").run(KEY);
  })();
}

/**
 * assessments gained no_name_mask, the teacher's word that a task's papers carry no
 * student names. A plain ADD COLUMN defaulting to 0, so every existing assessment
 * keeps requiring its mask. Idempotent: skipped once the column exists.
 */
function migrateAssessmentsNoNameMask(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(assessments)").all() as { name: string }[];
  if (columns.length === 0 || columns.some((c) => c.name === "no_name_mask")) return;
  instance.exec("ALTER TABLE assessments ADD COLUMN no_name_mask INTEGER NOT NULL DEFAULT 0");
}

/**
 * assessments gained report_instructions (+ mode): the teacher's own instructions for
 * how that assessment's reports are written. Plain ADD COLUMNs, so every existing
 * assessment keeps the standard rules. Idempotent.
 */
function migrateAssessmentsReportInstructions(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(assessments)").all() as { name: string }[];
  if (columns.length === 0) return;
  if (!columns.some((c) => c.name === "report_instructions")) {
    instance.exec("ALTER TABLE assessments ADD COLUMN report_instructions TEXT");
  }
  if (!columns.some((c) => c.name === "report_instructions_mode")) {
    instance.exec(
      "ALTER TABLE assessments ADD COLUMN report_instructions_mode TEXT NOT NULL DEFAULT 'add' CHECK (report_instructions_mode IN ('add', 'replace'))"
    );
  }
}

/**
 * assessments gained unit: the unit of work a task belongs to, so a student's
 * learning-target mastery can be read one unit at a time. Optional: when it is
 * empty the unit is read from the class plan by the assessment's date. A plain
 * ADD COLUMN, so every existing assessment keeps working. Idempotent.
 */
function migrateAssessmentsUnit(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(assessments)").all() as { name: string }[];
  if (columns.length === 0 || columns.some((c) => c.name === "unit")) return;
  instance.exec("ALTER TABLE assessments ADD COLUMN unit TEXT");
}

/**
 * Prior-knowledge learning targets. Each skill tag gains the fixed target it was
 * matched to (`target`: a target id, "other" for a real slip with no target yet,
 * "topic" for a slip that is topic knowledge, NULL for not matched yet) and the
 * suggestion it is waiting on. The quote stays as the note behind every tag.
 * Suggestions are the teacher's queue for slips the list does not cover; once
 * approved they become custom targets that sit beside the fixed list.
 * Plain ADD COLUMNs and CREATE IF NOT EXISTS, so existing data is untouched. Idempotent.
 */
function migrateSkillTargets(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(question_skill_tags)").all() as {
    name: string;
  }[];
  if (columns.length > 0) {
    if (!columns.some((c) => c.name === "target")) {
      instance.exec("ALTER TABLE question_skill_tags ADD COLUMN target TEXT");
    }
    if (!columns.some((c) => c.name === "suggestion_id")) {
      instance.exec("ALTER TABLE question_skill_tags ADD COLUMN suggestion_id INTEGER");
    }
  }
  instance.exec(`
    CREATE TABLE IF NOT EXISTS custom_skill_targets (
      id TEXT PRIMARY KEY,
      skill TEXT NOT NULL,
      statement TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS target_suggestions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      skill TEXT NOT NULL,
      statement TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'approved', 'merged', 'rejected')),
      target_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);
}

/**
 * The fixed learning-target library (lib/learning-targets/library.ts), applied
 * on every start so the database always matches it:
 *  - learning_targets gains code / course / unit / status ('library' | 'proposed');
 *  - each library target is inserted, or its wording and unit brought up to date
 *    (matched by code, so a reworded target keeps its questions);
 *  - any question still on one of its older wordings moves to it, the old wording
 *    becomes an alias (so the same text on a future paper lands here), and the old
 *    row goes; questions on a several-skills target are moved one by one;
 *  - old wordings no question uses are removed.
 * Anything else stays as 'proposed' for the teacher to approve or merge.
 */
function migrateLearningTargetLibrary(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(learning_targets)").all() as { name: string }[];
  if (columns.length === 0) return;
  const has = (name: string) => columns.some((c) => c.name === name);
  if (!has("code")) instance.exec("ALTER TABLE learning_targets ADD COLUMN code TEXT");
  if (!has("course")) instance.exec("ALTER TABLE learning_targets ADD COLUMN course TEXT");
  if (!has("unit")) instance.exec("ALTER TABLE learning_targets ADD COLUMN unit TEXT");
  if (!has("status")) {
    instance.exec("ALTER TABLE learning_targets ADD COLUMN status TEXT NOT NULL DEFAULT 'proposed'");
  }
  instance.exec(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_learning_targets_code ON learning_targets (code) WHERE code IS NOT NULL;
    CREATE TABLE IF NOT EXISTS learning_target_aliases (
      grade INTEGER NOT NULL,
      name TEXT NOT NULL,
      target_id INTEGER NOT NULL REFERENCES learning_targets(id) ON DELETE CASCADE,
      PRIMARY KEY (grade, name)
    );
  `);

  type Row = { id: number; code: string | null };
  const byCode = instance.prepare("SELECT id, code FROM learning_targets WHERE code = ?");
  const byName = instance.prepare("SELECT id, code FROM learning_targets WHERE grade = ? AND name = ?");
  const repoint = instance.prepare("UPDATE questions SET learning_target_id = ? WHERE learning_target_id = ?");
  const used = instance.prepare("SELECT COUNT(*) AS n FROM questions WHERE learning_target_id = ?");
  const drop = instance.prepare("DELETE FROM learning_targets WHERE id = ?");
  const alias = instance.prepare(
    "INSERT INTO learning_target_aliases (grade, name, target_id) VALUES (?, ?, ?) " +
      "ON CONFLICT (grade, name) DO UPDATE SET target_id = excluded.target_id"
  );
  const dropAliasesOf = instance.prepare("DELETE FROM learning_target_aliases WHERE target_id = ?");

  /** Moves everything on `oldId` to `newId` and removes the old row. */
  const absorb = (oldId: number, newId: number) => {
    if (oldId === newId) return;
    repoint.run(newId, oldId);
    instance.prepare("UPDATE learning_target_aliases SET target_id = ? WHERE target_id = ?").run(newId, oldId);
    drop.run(oldId);
  };

  // The built-in list is one teacher's own library. Another teacher's copy starts
  // empty and grows from her own papers.
  if (!builtInLibraryApplies(instance)) return;

  instance.transaction(() => {
    const idOf = new Map<string, number>();
    for (const t of TARGET_LIBRARY) {
      let row = byCode.get(t.code) as Row | undefined;
      const sameName = byName.get(t.grade, t.statement) as Row | undefined;
      if (!row && sameName && !sameName.code) {
        // An old row already has exactly the library wording: adopt it.
        instance.prepare("UPDATE learning_targets SET code = ? WHERE id = ?").run(t.code, sameName.id);
        row = { id: sameName.id, code: t.code };
      } else if (row && sameName && sameName.id !== row.id && !sameName.code) {
        // The new wording is taken by an uncoded row: fold it in before renaming.
        absorb(sameName.id, row.id);
      }
      if (!row) {
        const result = instance
          .prepare(
            "INSERT INTO learning_targets (grade, name, code, course, unit, status) VALUES (?, ?, ?, ?, ?, 'library')"
          )
          .run(t.grade, t.statement, t.code, t.course, t.unit);
        row = { id: Number(result.lastInsertRowid), code: t.code };
      }
      instance
        .prepare(
          "UPDATE learning_targets SET grade = ?, name = ?, course = ?, unit = ?, status = 'library' WHERE id = ?"
        )
        .run(t.grade, t.statement, t.course, t.unit, row.id);
      idOf.set(t.code, row.id);
    }

    // Questions on an old several-skills target, one by one.
    for (const o of QUESTION_OVERRIDES) {
      const to = idOf.get(o.code);
      if (!to) continue;
      instance
        .prepare(
          `UPDATE questions SET learning_target_id = ?
           WHERE number = ? AND assessment_id IN (SELECT id FROM assessments WHERE title = ?)
             AND learning_target_id IN (SELECT id FROM learning_targets WHERE code IS NULL)`
        )
        .run(to, o.number, o.assessment);
    }
    for (const s of SPLIT_TARGETS) {
      const row = byName.get(s.grade, s.name) as Row | undefined;
      if (row && !row.code && (used.get(row.id) as { n: number }).n === 0) {
        dropAliasesOf.run(row.id);
        drop.run(row.id);
      }
    }

    // Older wordings: move their questions, keep the wording as an alias.
    for (const t of TARGET_LIBRARY) {
      const to = idOf.get(t.code)!;
      for (const name of t.replaces) {
        if (name === t.statement) continue;
        const row = byName.get(t.grade, name) as Row | undefined;
        if (row && !row.code) absorb(row.id, to);
        alias.run(t.grade, name, to);
      }
    }

    for (const r of RETIRED_TARGETS) {
      const row = byName.get(r.grade, r.name) as Row | undefined;
      if (row && !row.code && (used.get(row.id) as { n: number }).n === 0) {
        dropAliasesOf.run(row.id);
        drop.run(row.id);
      }
    }
  })();
}

/**
 * Lines the student crossed out are taken out of the answer when a paper is
 * transcribed; this does the same, once, for papers transcribed before that. The
 * text stays on record, struck through, and the teacher can put any line back.
 * Recorded in app_settings, so a line put back afterwards is never taken out again.
 *
 * It runs once per key. The second pass is for Diploma papers: their lines start
 * with the part label ("(c) [crossed out] 228"), which the first pass did not
 * recognise, so none of their crossed-out lines came out. Every Diploma line still
 * marked crossed out is taken out once; the teacher puts back any that counts.
 */
function migrateOmitCrossedOut(instance: Database.Database, KEY: string): void {
  if (instance.prepare("SELECT 1 FROM app_settings WHERE key = ?").get(KEY)) return;
  const rows = instance
    .prepare("SELECT id, content FROM transcripts WHERE content LIKE '%[crossed out]%' COLLATE NOCASE")
    .all() as { id: number; content: string }[];
  const update = instance.prepare("UPDATE transcripts SET content = ? WHERE id = ?");
  instance.transaction(() => {
    for (const row of rows) {
      let content: TranscriptQuestion;
      try {
        content = JSON.parse(row.content) as TranscriptQuestion;
      } catch {
        continue; // a row that will not parse is left exactly as it is
      }
      if (!Array.isArray(content?.steps)) continue;
      const next = omitCrossedOut(content);
      if (next !== content) update.run(JSON.stringify(next), row.id);
    }
    instance.prepare("INSERT INTO app_settings (key, value) VALUES (?, 'done')").run(KEY);
  })();
}

/**
 * Once: papers whose criterion level was already saved or approved before that
 * started confirming the rubric ticks behind it get the same treatment, so the
 * statements she signed off stop showing as the tool's judgement.
 */
function migrateConfirmTicksOnSavedLevels(instance: Database.Database): void {
  const KEY = "migration:confirm-ticks-on-saved-levels";
  if (instance.prepare("SELECT 1 FROM app_settings WHERE key = ?").get(KEY)) return;
  instance.transaction(() => {
    instance.exec(`
      UPDATE descriptor_checks SET met_final = met_proposed
       WHERE met_final IS NULL AND met_proposed IS NOT NULL
         AND EXISTS (
           SELECT 1 FROM rubric_descriptors d JOIN criterion_levels cl
             ON cl.criterion = d.criterion AND cl.submission_id = descriptor_checks.submission_id
            WHERE d.id = descriptor_checks.descriptor_id AND cl.level_final IS NOT NULL
         )
    `);
    instance.prepare("INSERT INTO app_settings (key, value) VALUES (?, 'done')").run(KEY);
  })();
}

/**
 * The extra files of a student's submission: a project often comes as a Word
 * report plus a spreadsheet, or several PDFs. A PDF's pages are added to the
 * submission's page images (first_page..first_page+page_count-1); a Word file or
 * spreadsheet is kept as text, with roster names taken out.
 */
function migrateSubmissionDocuments(instance: Database.Database): void {
  instance.exec(`
    CREATE TABLE IF NOT EXISTS submission_documents (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
      original_name TEXT NOT NULL,
      file_path TEXT NOT NULL,
      kind TEXT NOT NULL CHECK (kind IN ('pdf', 'docx', 'sheet', 'html', 'image')),
      text TEXT NOT NULL DEFAULT '',
      first_page INTEGER,
      page_count INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS idx_submission_documents_submission ON submission_documents (submission_id);
  `);
}

/**
 * A submission's files can be a web page downloaded from Toddle, or a picture. The kind is
 * checked by a CHECK constraint, which SQLite cannot change in place, so a table
 * made before HTML and pictures were allowed is rebuilt with every row kept. Idempotent.
 */
export function migrateSubmissionDocumentsForHtml(instance: Database.Database): void {
  const row = instance
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'submission_documents'")
    .get() as { sql: string } | undefined;
  if (!row || row.sql.includes("'image'")) return;
  instance.transaction(() => {
    instance.exec(`
      CREATE TABLE submission_documents_new (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        submission_id INTEGER NOT NULL REFERENCES submissions(id) ON DELETE CASCADE,
        original_name TEXT NOT NULL,
        file_path TEXT NOT NULL,
        kind TEXT NOT NULL CHECK (kind IN ('pdf', 'docx', 'sheet', 'html', 'image')),
        text TEXT NOT NULL DEFAULT '',
        first_page INTEGER,
        page_count INTEGER,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );
      INSERT INTO submission_documents_new
        (id, submission_id, original_name, file_path, kind, text, first_page, page_count, created_at)
        SELECT id, submission_id, original_name, file_path, kind, text, first_page, page_count, created_at
          FROM submission_documents;
      DROP TABLE submission_documents;
      ALTER TABLE submission_documents_new RENAME TO submission_documents;
      CREATE INDEX IF NOT EXISTS idx_submission_documents_submission ON submission_documents (submission_id);
    `);
  })();
}

function migrateForFinancialMath(instance: Database.Database): void {
  const has = (table: string, column: string) =>
    (instance.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some(
      (c) => c.name === column
    );
  if (!has("classes", "course")) instance.exec("ALTER TABLE classes ADD COLUMN course TEXT");
  if (!has("students", "modified")) {
    instance.exec("ALTER TABLE students ADD COLUMN modified INTEGER NOT NULL DEFAULT 0");
  }
  if (!has("questions", "variant")) {
    instance.exec(
      "ALTER TABLE questions ADD COLUMN variant TEXT CHECK (variant IS NULL OR variant IN ('standard', 'modified'))"
    );
  }
}

/** A class's subject, for the subject profiles. NULL on every existing class: nothing changes for them. */
function migrateClassesSubject(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(classes)").all() as { name: string }[];
  if (columns.length === 0 || columns.some((c) => c.name === "subject")) return;
  instance.exec("ALTER TABLE classes ADD COLUMN subject TEXT");
}

/**
 * Whether reports for a class carry an "Ask AI for practice" prompt: 'on', 'off',
 * or NULL for the subject's default (on for mathematics, as before; off otherwise).
 */
function migrateClassesPracticePrompt(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(classes)").all() as { name: string }[];
  if (columns.length === 0 || columns.some((c) => c.name === "practice_prompt")) return;
  instance.exec("ALTER TABLE classes ADD COLUMN practice_prompt TEXT");
}

/** A Diploma class's own marking rules; NULL = the starting text for its subject (lib/profiles/dp-rules.ts). */
function migrateClassesDpRules(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(classes)").all() as { name: string }[];
  if (columns.length === 0 || columns.some((c) => c.name === "dp_rules")) return;
  instance.exec("ALTER TABLE classes ADD COLUMN dp_rules TEXT");
}

/**
 * Versions of one points test (lib/assessment/versions.ts): the assessment's list
 * of versions, the version each paper is, and a key entry kept for one version.
 * Plain ADD COLUMNs; NULL everywhere means no versions, so nothing else changes.
 */
function migrateTestVersions(instance: Database.Database): void {
  const has = (table: string, column: string) =>
    (instance.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some((c) => c.name === column);
  if (!has("assessments", "versions")) instance.exec("ALTER TABLE assessments ADD COLUMN versions TEXT");
  if (!has("submissions", "version")) instance.exec("ALTER TABLE submissions ADD COLUMN version TEXT");
  if (!has("worked_solutions", "version")) instance.exec("ALTER TABLE worked_solutions ADD COLUMN version TEXT");
}

/**
 * What the teacher's solution is to the grader: 'key' (the answer key, as always;
 * NULL means the same) or 'exemplar' (one good answer, not the only one).
 */
function migrateAssessmentsSolutionRole(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(assessments)").all() as { name: string }[];
  if (columns.length === 0 || columns.some((c) => c.name === "solution_role")) return;
  instance.exec("ALTER TABLE assessments ADD COLUMN solution_role TEXT");
}

/**
 * The teacher's own ticks on a student's next steps, her own ATL observations
 * (and a student's self-rating), and the one Self-Direction level she decides per
 * student. CREATE IF NOT EXISTS only, so existing data is untouched. Idempotent.
 */
function migrateStepsAndAtl(instance: Database.Database): void {
  instance.exec(`
    CREATE TABLE IF NOT EXISTS student_step_ticks (
      student_id INTEGER NOT NULL,
      step_key TEXT NOT NULL,
      done_at TEXT NOT NULL DEFAULT (date('now')),
      PRIMARY KEY (student_id, step_key)
    );
    CREATE TABLE IF NOT EXISTS atl_observations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      student_id INTEGER NOT NULL,
      cluster TEXT NOT NULL,
      level TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      source TEXT NOT NULL DEFAULT 'teacher' CHECK (source IN ('teacher', 'student')),
      observed_at TEXT NOT NULL DEFAULT (date('now')),
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS self_direction_decisions (
      student_id INTEGER PRIMARY KEY,
      level TEXT NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      decided_at TEXT NOT NULL DEFAULT (date('now'))
    );
  `);
}

/**
 * assessments gained a_by_descriptors: Criterion A judged against descriptors
 * instead of points. Defaults to 0, so every existing assessment marks as before.
 */
function migrateAssessmentsAByDescriptors(instance: Database.Database): void {
  const columns = instance.prepare("PRAGMA table_info(assessments)").all() as { name: string }[];
  if (columns.length === 0 || columns.some((c) => c.name === "a_by_descriptors")) return;
  instance.exec("ALTER TABLE assessments ADD COLUMN a_by_descriptors INTEGER NOT NULL DEFAULT 0");
}

function initDb(file: string): Database.Database {
  if (!fs.existsSync(path.dirname(file))) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
  }

  const instance = new Database(file);
  instance.pragma("journal_mode = WAL");
  instance.pragma("foreign_keys = ON");

  const schema = fs.readFileSync(SCHEMA_PATH, "utf-8");
  instance.exec(schema);

  // Rebuild migrations below DROP + rename tables that other tables still
  // reference (e.g. classes <- students, assessments <- questions, questions
  // <- transcripts/gradings). SQLite's FK enforcement would otherwise treat
  // the drop as a cascading DELETE and reject it, so checks are disabled for
  // this phase only (per SQLite's documented procedure for schema changes)
  // and restored immediately after. This pragma is a no-op mid-transaction,
  // so it must be toggled here, outside each migration's own transaction.
  instance.pragma("foreign_keys = OFF");
  migrateExternalDataCheck(instance);
  migrateClassesForDp(instance);
  migrateLearningTargetsGradeCheck(instance);
  migrateAssessmentsForDp(instance);
  migrateQuestionsForDp(instance);
  migrateSubmissionsForErrorScan(instance);
  migrateSubmissionsForSkillScan(instance);
  migrateIaExplorationsForCalibration(instance);
  migrateAssessmentsForClassScope(instance);
  migrateAssessmentFilePaths(instance);
  migrateSheetMarksForKeptComparison(instance);
  migrateSheetMarksForParts(instance);
  migrateForFinancialMath(instance);
  migrateCourseToFreeText(instance);
  migrateExternalDataPeriod(instance);
  migrateAssessmentsNoNameMask(instance);
  migrateAssessmentsReportInstructions(instance);
  migrateAssessmentsUnit(instance);
  migrateSkillTargets(instance);
  migrateLearningTargetLibrary(instance);
  migrateConfirmTicksOnSavedLevels(instance);
  migrateSubmissionDocuments(instance);
  migrateSubmissionDocumentsForHtml(instance);
  migrateOmitCrossedOut(instance, "migration:omit-crossed-out");
  migrateOmitCrossedOut(instance, "migration:omit-crossed-out-after-part-label");
  migrateClassesSubject(instance);
  migrateClassesPracticePrompt(instance);
  migrateClassesDpRules(instance);
  migrateAssessmentsAByDescriptors(instance);
  migrateAssessmentsSolutionRole(instance);
  migrateTestVersions(instance);
  migrateStepsAndAtl(instance);
  instance.pragma("foreign_keys = ON");

  if (file === PREVIEW_DB) offsetIds(instance);
  seedStyleExamples(instance);

  return instance;
}

let openPath: string | undefined;

/**
 * Returns the SQLite connection, creating the file + schema on first call. When
 * the preview is switched on or off it closes the one open and opens the other.
 */
export function getDb(): Database.Database {
  const want = currentDbPath();
  if (db && openPath !== want) {
    db.close();
    db = undefined;
  }
  if (!db) {
    db = initDb(want);
    openPath = want;
  }
  return db;
}
