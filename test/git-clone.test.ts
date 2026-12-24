import assert from "node:assert/strict";
import { test } from "node:test";
import {
  parseGitScanSource,
  parseGithubSlug,
  parseGitlabSlug,
  plannedGitCheckoutPath,
} from "../src/scan/git-clone.js";

test("parseGitScanSource accepts github shorthand and ref suffix", () => {
  const a = parseGitScanSource("YangYang-Research/yang-pqc");
  assert.equal(a.remoteUrl, "https://github.com/YangYang-Research/yang-pqc.git");
  assert.equal(a.host, "github.com");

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

test("parseGitScanSource accepts gitlab URLs, nested groups, and ref", () => {
  const a = parseGitScanSource("https://gitlab.com/group/sub/project.git#dev");
  assert.equal(a.host, "gitlab.com");
  assert.equal(a.remoteUrl, "https://gitlab.com/group/sub/project.git");
  assert.equal(a.projectPath, "group/sub/project");
  assert.equal(a.owner, "group/sub");
  assert.equal(a.repo, "project");
  assert.equal(a.ref, "dev");

  const b = parseGitScanSource("git@gitlab.com:o/r.git");
  assert.equal(b.remoteUrl, "https://gitlab.com/o/r.git");

  const c = parseGitScanSource("gitlab.com/o/r");
  assert.equal(c.projectPath, "o/r");

  assert.deepEqual(parseGitlabSlug("https://gitlab.com/o/r/-/tree/main"), { path: "o/r" });
});

test("plannedGitCheckoutPath is under yang-pqc-workspace/git-cache", () => {
  const p = plannedGitCheckoutPath("o/r", "/tmp/wd");
  assert.match(p, /\/yang-pqc-workspace\/git-cache\/[a-f0-9]{16}$/);
  const g = plannedGitCheckoutPath("https://gitlab.com/o/r", "/tmp/wd");
  assert.match(g, /\/yang-pqc-workspace\/git-cache\/[a-f0-9]{16}$/);
});

test("parseGitScanSource rejects invalid input", () => {
  assert.throws(() => parseGitScanSource(""), /Empty/);
  assert.throws(() => parseGitScanSource("not-a-remote"), /Unsupported/);
  assert.throws(() => parseGitScanSource("https://bitbucket.org/o/r.git"), /Unsupported/);
  assert.throws(() => parseGitScanSource("https://gitlab.com/only-group"), /Unsupported/);
});
