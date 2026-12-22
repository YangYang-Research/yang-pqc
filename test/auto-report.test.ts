import assert from "node:assert/strict";
import { test } from "node:test";
import { ypqcAutoReportPath } from "../src/cli/auto-report.js";

test("ypqcAutoReportPath uses ypqc timestamp json in cwd", () => {
  const p = ypqcAutoReportPath(new Date(2026, 11, 22, 11, 45, 30), "/tmp/cwd");
  assert.equal(p, "/tmp/cwd/ypqc-20261222-114530.json");
});