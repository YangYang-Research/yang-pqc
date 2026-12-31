import assert from "node:assert/strict";
import test from "node:test";
import {
  canAccessApiKeys,
  canAccessUserAdmin,
  canWriteWorkspace,
} from "../src/web/workspace-role.js";

test("workspace roles permissions", () => {
  assert.equal(canAccessApiKeys("admin"), true);
  assert.equal(canAccessApiKeys("maintainer"), false);
  assert.equal(canAccessUserAdmin("admin"), true);
  assert.equal(canAccessUserAdmin("viewer"), false);
  assert.equal(canWriteWorkspace("viewer"), false);
  assert.equal(canWriteWorkspace("maintainer"), true);
});