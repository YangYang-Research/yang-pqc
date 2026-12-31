import assert from "node:assert/strict";
import type { IncomingMessage } from "node:http";
import test from "node:test";
import { parseDebugRoleHeader, resolveRequestRole } from "../src/web/debug-role.js";
import { resolveWebServerRuntime } from "../src/web/web-server-runtime.js";

function req(headers: Record<string, string | string[] | undefined>): IncomingMessage {
  return { headers } as IncomingMessage;
}

test("x-role override applies only in debug", () => {
  const debug = resolveWebServerRuntime({ debug: true });
  const prod = resolveWebServerRuntime({});

  assert.equal(resolveRequestRole("admin", req({}), debug), "admin");
  assert.equal(resolveRequestRole("admin", req({ "x-role": "viewer" }), debug), "viewer");
  assert.equal(resolveRequestRole("admin", req({ "x-role": "maintainer" }), debug), "maintainer");
  assert.equal(resolveRequestRole("admin", req({ "x-role": "viewer" }), prod), "admin");
  assert.equal(resolveRequestRole(null, req({ "x-role": "admin" }), debug), null);

  assert.equal(parseDebugRoleHeader(req({ "x-role": "nope" })), "invalid");
  assert.equal(parseDebugRoleHeader(req({})), undefined);
  assert.equal(resolveRequestRole("admin", req({ "x-role": "nope" }), debug), "admin");
});