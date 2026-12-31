import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { verifyPassword } from "../src/web/crypto-util.js";
import { openWebDb } from "../src/web/db.js";
import {
  changeLocalUserPassword,
  createLocalUser,
  getLocalUserAuth,
} from "../src/web/local-users.js";
import { validateNewPassword } from "../src/web/password-policy.js";
import { validateUsername } from "../src/web/username-policy.js";

test("username must be at least 5 characters", () => {
  assert.equal(validateUsername("ab"), "Username must be at least 5 characters");
  assert.equal(validateUsername("  abc  "), "Username must be at least 5 characters");
  assert.equal(validateUsername("admin"), null);
  assert.equal(validateUsername("  valid "), null);
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-user-"));
  try {
    const db = openWebDb(cwd);
    assert.throws(
      () =>
        createLocalUser(db, { username: "tiny", password: "Secret1!", role: "viewer" }),
      /at least 5 characters/,
    );
    const user = createLocalUser(db, {
      username: "viewer1",
      password: "1",
      role: "viewer",
    });
    assert.equal(user.username, "viewer1");
    assert.equal(user.must_change_password, true);
    assert.throws(
      () => createLocalUser(db, { username: "viewer2", password: "", role: "viewer" }),
      /Password is required/,
    );
    assert.throws(
      () => changeLocalUserPassword(db, user.id, { newPassword: "1" }),
      /at least 8 characters/,
    );
    changeLocalUserPassword(db, user.id, { newPassword: "Secret1!" });
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("default admin must change password until updated", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-user-"));
  try {
    const db = openWebDb(cwd);
    const row = db
      .prepare("SELECT id FROM ypqc_local_users WHERE username = ?")
      .get("admin") as { id: string };
    const auth = getLocalUserAuth(db, row.id);
    assert.equal(auth?.must_change_password, true);
    assert.equal(auth?.role, "admin");
    assert.notEqual(validateNewPassword("short"), null);
    assert.equal(validateNewPassword("Secret1!"), null);
    changeLocalUserPassword(db, row.id, { newPassword: "Secret1!" });
    const after = getLocalUserAuth(db, row.id);
    assert.equal(after?.must_change_password, false);
    const hash = db
      .prepare("SELECT password_hash FROM ypqc_local_users WHERE id = ?")
      .get(row.id) as { password_hash: string };
    assert.equal(verifyPassword("Secret1!", hash.password_hash), true);
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});