import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { fileURLToPath } from "node:url";
import { yangPqcWorkspaceDir } from "../cli/auto-report.js";
import { hashPassword, randomId } from "./crypto-util.js";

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
  const indexes = db.prepare("PRAGMA index_list(ypqc_projects)").all() as { name: string }[];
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
      "INSERT INTO ypqc_local_users (id, username, password_hash) VALUES (?, ?, ?)",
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