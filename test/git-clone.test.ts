import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseGitScanSource,
  parseGithubSlug,
  plannedGitCheckoutPath,
} from "../src/scan/git-clone.js";

test("parseGitScanSource accepts github shorthand and ref suffix", () => {
  const a = parseGitScanSource("YangYang-Research/yang-pqc");
  assert.equal(a.remoteUrl, "https://github.com/YangYang-Research/yang-pqc.git");

  const b = parseGitScanSource("https://github.com/o/r.git#main");
  assert.equal(b.remoteUrl, "https://github.com/o/r.git");
  assert.equal(b.ref, "main");
  assert.equal(b.display, "https://github.com/o/r.git#main");
});

test("parseGithubSlug reads https and git@ github remotes", () => {
  assert.deepEqual(parseGithubSlug("https://github.com/o/r.git"), { owner: "o", repo: "r" });
  assert.deepEqual(parseGithubSlug("git@github.com:o/r.git"), { owner: "o", repo: "r" });
  assert.equal(parseGithubSlug("https://gitlab.com/o/r.git"), null);
});

test("plannedGitCheckoutPath is under yang-pqc-workspace/git-cache", () => {
  const p = plannedGitCheckoutPath("o/r", "/tmp/wd");
  assert.match(p, /\/yang-pqc-workspace\/git-cache\/[a-f0-9]{16}$/);
});

test("parseGitScanSource rejects invalid input", () => {
  assert.throws(() => parseGitScanSource(""), /Empty/);
  assert.throws(() => parseGitScanSource("not-a-remote"), /Only GitHub/);
  assert.throws(() => parseGitScanSource("https://gitlab.com/o/r.git"), /Only GitHub/);
});