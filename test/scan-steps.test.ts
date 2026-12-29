import assert from "node:assert/strict";
import test from "node:test";
import { buildScanSteps } from "../src/cli/scan-ui.js";

test("buildScanSteps numbers URL-only remote probes", () => {
  const steps = buildScanSteps({ tls: true, jwks: true });
  assert.deepEqual(steps, ["tls-endpoint", "tls-pq-offer", "jwks"]);
});

test("buildScanSteps includes walk phases when filesystem", () => {
  const steps = buildScanSteps({ filesystem: true, tls: true, jwks: true });
  assert.equal(steps.indexOf("tls-endpoint"), steps.length - 3);
  assert.ok(steps.includes("jwks"));
});