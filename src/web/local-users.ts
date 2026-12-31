import type { DatabaseSync } from "node:sqlite";
import { hashPassword, randomId, verifyPassword } from "./crypto-util.js";
import { validateNewPassword } from "./password-policy.js";
import { validateUsername } from "./username-policy.js";
import { parseWorkspaceRole, type WorkspaceRole } from "./workspace-role.js";

export type LocalUserAuth = {
  username: string;
  must_change_password: boolean;
  role: WorkspaceRole;
};

export type LocalUserRow = {
  id: string;
  username: string;
  role: WorkspaceRole;
  must_change_password: boolean;
  created_at: string;
};

export function getUserRole(db: DatabaseSync, userId: string): WorkspaceRole | null {
  const row = db
    .prepare("SELECT role FROM ypqc_local_users WHERE id = ? LIMIT 1")
    .get(userId) as { role: string } | undefined;
  return row ? parseWorkspaceRole(row.role) : null;
}

export function getLocalUserAuth(db: DatabaseSync, userId: string): LocalUserAuth | null {
  const row = db
    .prepare(
      "SELECT username, must_change_password, role FROM ypqc_local_users WHERE id = ? LIMIT 1",
    )
    .get(userId) as { username: string; must_change_password: number; role: string } | undefined;
  if (!row) return null;
  const role = parseWorkspaceRole(row.role);
  if (!role) return null;
  return {
    username: row.username,
    must_change_password: row.must_change_password === 1,
    role,
  };
}

export function listLocalUsers(db: DatabaseSync): LocalUserRow[] {
  return (
    db
      .prepare(
        `SELECT id, username, role, must_change_password, created_at
         FROM ypqc_local_users ORDER BY username COLLATE NOCASE ASC`,
      )
      .all() as {
      id: string;
      username: string;
      role: string;
      must_change_password: number;
      created_at: string;
    }[]
  ).map((row) => {
    const role = parseWorkspaceRole(row.role);
    if (!role) throw new Error(`Invalid role for user ${row.username}`);
    return {
      id: row.id,
      username: row.username,
      role,
      must_change_password: row.must_change_password === 1,
      created_at: row.created_at,
    };
  });
}

export function createLocalUser(
  db: DatabaseSync,
  input: { username: string; password: string; role: WorkspaceRole },
): LocalUserRow {
  const username = input.username.trim();
  const usernameError = validateUsername(username);
  if (usernameError) throw new Error(usernameError);
  const role = input.role;
  if (!input.password) throw new Error("Password is required");
  const exists = db
    .prepare("SELECT 1 FROM ypqc_local_users WHERE username = ? COLLATE NOCASE LIMIT 1")
    .get(username);
  if (exists) throw new Error("Username already exists");
  const id = randomId();
  db.prepare(
    `INSERT INTO ypqc_local_users (id, username, password_hash, must_change_password, role)
     VALUES (?, ?, ?, 1, ?)`,
  ).run(id, username, hashPassword(input.password), role);
  const rows = listLocalUsers(db).filter((u) => u.id === id);
  return rows[0]!;
}

export function updateLocalUserRole(
  db: DatabaseSync,
  actorId: string,
  targetUserId: string,
  role: WorkspaceRole,
): void {
  if (actorId === targetUserId && role !== "admin") {
    throw new Error("You cannot remove your own admin access");
  }
  const target = db
    .prepare("SELECT id FROM ypqc_local_users WHERE id = ?")
    .get(targetUserId) as { id: string } | undefined;
  if (!target) throw new Error("User not found");
  if (role !== "admin") {
    const adminCount = (
      db.prepare("SELECT COUNT(*) AS c FROM ypqc_local_users WHERE role = 'admin'").get() as {
        c: number;
      }
    ).c;
    const targetIsAdmin = getUserRole(db, targetUserId) === "admin";
    if (targetIsAdmin && adminCount <= 1) {
      throw new Error("Cannot demote the only admin");
    }
  }
  db.prepare("UPDATE ypqc_local_users SET role = ? WHERE id = ?").run(role, targetUserId);
}

export function changeLocalUserPassword(
  db: DatabaseSync,
  userId: string,
  input: { currentPassword?: string; newPassword: string },
): void {
  const newPassword = input.newPassword ?? "";
  const policyError = validateNewPassword(newPassword);
  if (policyError) throw new Error(policyError);
  const row = db
    .prepare("SELECT password_hash, must_change_password FROM ypqc_local_users WHERE id = ?")
    .get(userId) as { password_hash: string; must_change_password: number } | undefined;
  if (!row) throw new Error("User not found");

  const mustChange = row.must_change_password === 1;
  if (mustChange) {
    if (verifyPassword(newPassword, row.password_hash)) {
      throw new Error("Choose a password different from the current one");
    }
  } else {
    const current = input.currentPassword ?? "";
    if (!verifyPassword(current, row.password_hash)) {
      throw new Error("Current password is incorrect");
    }
    if (current === newPassword) {
      throw new Error("New password must be different from the current password");
    }
  }

  db.prepare(
    "UPDATE ypqc_local_users SET password_hash = ?, must_change_password = 0 WHERE id = ?",
  ).run(hashPassword(newPassword), userId);
}