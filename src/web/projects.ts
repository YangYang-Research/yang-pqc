import type { DatabaseSync } from "node:sqlite";
import { defaultProjectId } from "./db.js";
import { randomId } from "./crypto-util.js";

export type ProjectRow = {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  report_count: number;
};

export function requireProjectId(db: DatabaseSync, id?: string | null): string {
  const trimmed = id?.trim();
  if (trimmed) {
    const row = db.prepare("SELECT id FROM ypqc_projects WHERE id = ? LIMIT 1").get(trimmed) as
      | { id: string }
      | undefined;
    if (!row) throw new Error(`Unknown project_id: ${trimmed}`);
    return trimmed;
  }
  return defaultProjectId(db);
}

const DUPLICATE_NAME_MSG = "Project name already exists";

function normalizedProjectName(name: string): string {
  return name.trim();
}

function projectNameTaken(db: DatabaseSync, name: string, excludeId?: string): boolean {
  const n = normalizedProjectName(name);
  const row = excludeId
    ? (db
        .prepare(
          `SELECT id FROM ypqc_projects
           WHERE lower(trim(name)) = lower(?) AND id != ? LIMIT 1`,
        )
        .get(n, excludeId) as { id: string } | undefined)
    : (db
        .prepare(
          `SELECT id FROM ypqc_projects WHERE lower(trim(name)) = lower(?) LIMIT 1`,
        )
        .get(n) as { id: string } | undefined);
  return Boolean(row);
}

export function listProjects(db: DatabaseSync): ProjectRow[] {
  return db
    .prepare(
      `SELECT p.id, p.name, p.description, p.created_at,
              (SELECT COUNT(DISTINCT r.scan_series_id) FROM ypqc_cbom_reports r WHERE r.project_id = p.id) AS report_count
       FROM ypqc_projects p
       ORDER BY p.created_at ASC`,
    )
    .all() as ProjectRow[];
}

export function createProject(
  db: DatabaseSync,
  name: string,
  description?: string,
): { id: string; name: string } {
  const trimmed = normalizedProjectName(name);
  if (!trimmed) throw new Error("Project name is required");
  if (trimmed.length > 128) throw new Error("Project name too long (max 128)");
  if (projectNameTaken(db, trimmed)) throw new Error(DUPLICATE_NAME_MSG);
  const id = randomId();
  const desc = description?.trim().slice(0, 512) || null;
  try {
    db.prepare(
      "INSERT INTO ypqc_projects (id, name, description) VALUES (?, ?, ?)",
    ).run(id, trimmed, desc);
  } catch (err) {
    if (err instanceof Error && /UNIQUE constraint failed/i.test(err.message)) {
      throw new Error(DUPLICATE_NAME_MSG);
    }
    throw err;
  }
  return { id, name: trimmed };
}

export function updateProject(
  db: DatabaseSync,
  id: string,
  name: string,
  description?: string,
): void {
  const trimmed = normalizedProjectName(name);
  if (!trimmed) throw new Error("Project name is required");
  if (trimmed.length > 128) throw new Error("Project name too long (max 128)");
  const pid = id.trim();
  if (projectNameTaken(db, trimmed, pid)) throw new Error(DUPLICATE_NAME_MSG);
  const desc = description?.trim().slice(0, 512) || null;
  let result;
  try {
    result = db
      .prepare(
        "UPDATE ypqc_projects SET name = ?, description = ?, updated_at = datetime('now') WHERE id = ?",
      )
      .run(trimmed, desc, pid);
  } catch (err) {
    if (err instanceof Error && /UNIQUE constraint failed/i.test(err.message)) {
      throw new Error(DUPLICATE_NAME_MSG);
    }
    throw err;
  }
  if (result.changes === 0) throw new Error("Unknown project_id");
}

export function deleteProject(db: DatabaseSync, id: string): boolean {
  const trimmed = id.trim();
  if (!trimmed) return false;
  const result = db.prepare("DELETE FROM ypqc_projects WHERE id = ?").run(trimmed);
  return result.changes > 0;
}