import assert from "node:assert/strict";
import test from "node:test";
import { normalizeScanTarget, scanFilesystemRoot, scanTargetsSame } from "../src/scan-target.js";

test("normalizeScanTarget reads path and url", () => {
  assert.deepEqual(normalizeScanTarget({ path: "/repo", url: "https://a.example" }), {
    path: "/repo",
    url: "https://a.example",
  });
});

test("scanTargetsSame normalizes paths and matches repo folder name", () => {
  assert.equal(
    scanTargetsSame(
      { path: "/Users/me/work/yang-pqc", url: null },
      { path: "/Users/other/yang-pqc", url: null },
    ),
    true,
  );
  assert.equal(
    scanTargetsSame({ path: "/repo/a", url: null }, { path: "/repo/b", url: null }),
    false,
  );
});

test("scanFilesystemRoot prefers target.path", () => {
  assert.equal(scanFilesystemRoot({ path: "/repo", url: "https://x" }, "/cwd"), "/repo");
  assert.equal(scanFilesystemRoot({ path: null, url: "https://x" }, "/cwd"), "/cwd");
});