import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { yangPqcWorkspaceDir } from "../cli/auto-report.js";
import { hashPassword, randomId, verifyPassword } from "./crypto-util.js";

const DEFAULT_ADMIN_USER = "admin";
const DEFAULT_ADMIN_PASS = "1";
export function webDbPath(cwd = process.cwd()): string {
  return join(yangPqcWorkspaceDir(cwd), "web", "yang-pqc-web.db");
}

function schemaSql(): string {
  const here = dirname(fileURLToPath(import.meta.url));
  return readFileSync(join(here, "schema.sql"), "utf8");
}

export type WebDb = DatabaseSync;

export function openWebDb(cwd = process.cwd()): WebDb {
  const path = webDbPath(cwd);
  mkdirSync(dirname(path), { recursive: true });
  const db = new DatabaseSync(path);
  db.exec(schemaSql());
  migrateWebDb(db);
  seedDefaults(db);
  return db;
}

function migrateWebDb(db: WebDb): void {
  const cols = db.prepare("PRAGMA table_info(ypqc_api_keys)").all() as { name: string }[];
  if (!cols.some((c) => c.name === "project_id")) {
    db.exec(
      "ALTER TABLE ypqc_api_keys ADD COLUMN project_id TEXT REFERENCES ypqc_projects(id) ON DELETE SET NULL",
    );
  }
  const reportCols = db.prepare("PRAGMA table_info(ypqc_cbom_reports)").all() as { name: string }[];
  const reportColNames = new Set(reportCols.map((c) => c.name));
  if (!reportColNames.has("scan_target_json")) {
    db.exec("ALTER TABLE ypqc_cbom_reports ADD COLUMN scan_target_json TEXT");
  }
  if (!reportColNames.has("scan_series_id")) {
    db.exec("ALTER TABLE ypqc_cbom_reports ADD COLUMN scan_series_id TEXT");
    db.exec("ALTER TABLE ypqc_cbom_reports ADD COLUMN scan_version INTEGER NOT NULL DEFAULT 1");
    db.exec("UPDATE ypqc_cbom_reports SET scan_series_id = id WHERE scan_series_id IS NULL");
  }
  db.exec("DROP INDEX IF EXISTS ypqc_cbom_reports_project_content");
  const indexes = db.prepare("PRAGMA index_list(ypqc_projects)").all() as { name: string }[];
  const userCols = db.prepare("PRAGMA table_info(ypqc_local_users)").all() as { name: string }[];
  if (!userCols.some((c) => c.name === "role")) {
    db.exec("ALTER TABLE ypqc_local_users ADD COLUMN role TEXT NOT NULL DEFAULT 'viewer'");
    db.prepare("UPDATE ypqc_local_users SET role = 'maintainer' WHERE role = 'viewer'").run();
    db.prepare("UPDATE ypqc_local_users SET role = 'admin' WHERE username = ?").run(
      DEFAULT_ADMIN_USER,
    );
  }
  if (!userCols.some((c) => c.name === "must_change_password")) {
    db.exec(
      "ALTER TABLE ypqc_local_users ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0",
    );
    const users = db
      .prepare("SELECT id, username, password_hash FROM ypqc_local_users")
      .all() as { id: string; username: string; password_hash: string }[];
    for (const u of users) {
      if (
        u.username === DEFAULT_ADMIN_USER &&
        verifyPassword(DEFAULT_ADMIN_PASS, u.password_hash)
      ) {
        db.prepare("UPDATE ypqc_local_users SET must_change_password = 1 WHERE id = ?").run(u.id);
      }
    }
  }
  if (!indexes.some((i) => i.name === "ypqc_projects_name_unique")) {
    try {
      db.exec(
        "CREATE UNIQUE INDEX ypqc_projects_name_unique ON ypqc_projects (name COLLATE NOCASE)",
      );
    } catch {
      // Existing DB may already have duplicate names; app-level checks still apply.
    }
  }
}

function seedDefaults(db: WebDb): void {
  const userCount = db.prepare("SELECT COUNT(*) AS c FROM ypqc_local_users").get() as { c: number };
  if (userCount.c === 0) {
    const id = randomId();
    db.prepare(
      `INSERT INTO ypqc_local_users (id, username, password_hash, must_change_password, role)
       VALUES (?, ?, ?, 1, 'admin')`,
    ).run(id, DEFAULT_ADMIN_USER, hashPassword(DEFAULT_ADMIN_PASS));
  }
}

/** Remove all projects and CBOM scans; keep users, sessions, and API keys (project_id cleared). */
export function wipeWebProjectsAndScans(db: WebDb): void {
  db.exec("BEGIN");
  try {
    db.prepare("DELETE FROM ypqc_cbom_findings").run();
    db.prepare("DELETE FROM ypqc_cbom_reports").run();
    db.prepare("DELETE FROM ypqc_projects").run();
    db.prepare("UPDATE ypqc_api_keys SET project_id = NULL").run();
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}

/** Truncate projects/scans in existing web SQLite; no-op if file missing. */
export function clearWebProjectsAndScans(cwd = process.cwd()): boolean {
  const path = webDbPath(cwd);
  if (!existsSync(path)) return false;
  const db = new DatabaseSync(path);
  try {
    wipeWebProjectsAndScans(db);
  } finally {
    db.close();
  }
  return true;
}

/** Delete web SQLite file (users, sessions, API keys, projects, scans). Re-created on next `yang-pqc web`. */
export function resetWebDb(cwd = process.cwd()): boolean {
  const path = webDbPath(cwd);
  if (!existsSync(path)) return false;
  rmSync(path, { force: true });
  return true;
}

export function defaultProjectId(db: WebDb): string {
  const row = db.prepare("SELECT id FROM ypqc_projects ORDER BY created_at ASC LIMIT 1").get() as
    | { id: string }
    | undefined;
  if (!row) throw new Error("No ypqc_projects row");
  return row.id;
}