import assert from "node:assert/strict";
import { test } from "node:test";
import {
  bannerWorkspaceFolder,
  formatBannerWorkspaceRelativePath,
  reportTargetFromScanInput,
  slugifyReportTarget,
  ypqcAutoBaselinePathFromReport,
  ypqcAutoReportPath,
  ypqcAutoVerifyReportPath,
} from "../src/cli/auto-report.js";

test("ypqcAutoReportPath uses yang-pqc-workspace/cbom with ypqc-cbom prefix", () => {
  const p = ypqcAutoReportPath("my-app", new Date(2026, 11, 22, 11, 45, 30), "/tmp/cwd");
  assert.equal(
    p,
    "/tmp/cwd/yang-pqc-workspace/cbom/ypqc-cbom-my-app-20261222-114530.json",
  );
});

test("bannerWorkspaceFolder resolves absolute workspace root", () => {
  assert.equal(bannerWorkspaceFolder("/tmp/cwd"), "/tmp/cwd/yang-pqc-workspace");
});

test("formatBannerWorkspaceRelativePath shortens paths under workspace", () => {
  assert.equal(
    formatBannerWorkspaceRelativePath(
      "/tmp/cwd/yang-pqc-workspace/baseline/ypqc-cbom-baseline-x.json",
      "/tmp/cwd",
    ),
    "/yang-pqc-workspace/baseline/ypqc-cbom-baseline-x.json",
  );
  assert.equal(
    formatBannerWorkspaceRelativePath("/etc/outside.json", "/tmp/cwd"),
    "/etc/outside.json",
  );
});

test("ypqcAutoVerifyReportPath uses yang-pqc-workspace/verify with ypqc-verify prefix", () => {
  const p = ypqcAutoVerifyReportPath("leakcanary", new Date(2026, 11, 23, 20, 20, 59), "/tmp/cwd");
  assert.equal(
    p,
    "/tmp/cwd/yang-pqc-workspace/verify/ypqc-verify-leakcanary-20261223-202059.json",
  );
});

test("ypqcAutoBaselinePathFromReport uses target slug and new build timestamp", () => {
  const p = ypqcAutoBaselinePathFromReport(
    "/tmp/cwd/yang-pqc-workspace/cbom/ypqc-cbom-my-app-20261222-114530.json",
    new Date(2026, 11, 23, 21, 5, 0),
    "/tmp/cwd",
  );
  assert.equal(
    p,
    "/tmp/cwd/yang-pqc-workspace/baseline/ypqc-cbom-baseline-my-app-20261223-210500.json",
  );
});

test("slugifyReportTarget normalizes unsafe characters", () => {
  assert.equal(slugifyReportTarget("My_App.Name"), "my-app-name");
});

test("reportTargetFromScanInput prefers repo, then folder, then url host", () => {
  assert.equal(reportTargetFromScanInput({ gitRepoName: "yang-pqc" }), "yang-pqc");
  assert.equal(reportTargetFromScanInput({ scanRootBasename: "yang-studio" }), "yang-studio");
  assert.equal(reportTargetFromScanInput({ tlsUrls: ["https://api.example.com/path"] }), "api-example-com");
});