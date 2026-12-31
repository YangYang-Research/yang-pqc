import assert from "node:assert/strict";
import test from "node:test";
import {
  publicRuntimePayload,
  resolveWebServerRuntime,
} from "../src/web/web-server-runtime.js";

test("resolveWebServerRuntime maps --debug to debug profile", () => {
  const debug = resolveWebServerRuntime({ debug: true });
  assert.equal(debug.mode, "debug");
  assert.equal(debug.apiRequestLogging, true);
  assert.equal(debug.staticNoCache, true);
  assert.equal(debug.exposeErrorDetails, true);
  assert.equal(debug.allowDebugRoleHeader, true);

  const prod = resolveWebServerRuntime({});
  assert.equal(prod.mode, "production");
  assert.equal(prod.apiRequestLogging, false);
  assert.equal(prod.staticNoCache, false);
  assert.equal(prod.exposeErrorDetails, false);
  assert.equal(prod.allowDebugRoleHeader, false);

  assert.deepEqual(publicRuntimePayload(debug), { mode: "debug", debugRoleSwitch: true });
  assert.deepEqual(publicRuntimePayload(prod), {
    mode: "production",
    debugRoleSwitch: false,
  });
});