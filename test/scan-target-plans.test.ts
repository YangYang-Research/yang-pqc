import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildScanTargetPlans,
  outputPathForScanTarget,
} from "../src/cli/scan-target-plans.js";

test("buildScanTargetPlans splits path and each -u into separate plans", () => {
  const plans = buildScanTargetPlans({
    scanPath: ".",
    urlInputs: ["https://a.example.com", "ssh://b.internal"],
    cwd: "/tmp/cwd",
  });
  assert.equal(plans.length, 3);
  assert.equal(plans[0]!.filesystemScan, true);
  assert.equal(plans[1]!.tlsUrls?.[0], "https://a.example.com");
  assert.equal(plans[2]!.sshUrls?.[0], "ssh://b.internal");
});

test("outputPathForScanTarget suffixes slug when multiple targets", () => {
  assert.equal(outputPathForScanTarget("out.sarif", "api-example-com", 2), "out-api-example-com.sarif");
  assert.equal(outputPathForScanTarget("out.sarif", "api-example-com", 1), "out.sarif");
});