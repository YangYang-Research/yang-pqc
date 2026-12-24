import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  parseGitScanSource,
  parseGithubSlug,
  parseGitlabSlug,
  plannedGitCheckoutPath,
  replaceCheckoutDir,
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
  assert.equal(b.cloneUrl, "git@gitlab.com:o/r.git");

  const c = parseGitScanSource("gitlab.com/o/r");
  assert.equal(c.projectPath, "o/r");

  assert.deepEqual(parseGitlabSlug("https://gitlab.com/o/r/-/tree/main"), {
    host: "gitlab.com",
    path: "o/r",
    protocol: "https",
  });
});

test("parseGitScanSource accepts self-hosted GitLab on any host", () => {
  const a = parseGitScanSource("https://gitlab.example.com/group/sub/app.git#main");
  assert.equal(a.host, "gitlab.example.com");
  assert.equal(a.protocol, "https");
  assert.equal(a.remoteUrl, "https://gitlab.example.com/group/sub/app.git");
  assert.equal(a.projectPath, "group/sub/app");
  assert.equal(a.ref, "main");

  const b = parseGitScanSource("git@git.corp.local:g/p.git");
  assert.equal(b.host, "git.corp.local");
  assert.equal(b.projectPath, "g/p");
  assert.equal(b.cloneUrl, "git@git.corp.local:g/p.git");

  const c = parseGitScanSource("http://gitlab.internal:8080/g/p");
  assert.equal(c.host, "gitlab.internal:8080");
  assert.equal(c.protocol, "http");
  assert.equal(c.remoteUrl, "http://gitlab.internal:8080/g/p.git");
});

test("plannedGitCheckoutPath is under yang-pqc-workspace/git-cache", () => {
  const p = plannedGitCheckoutPath("o/r", "/tmp/wd");
  assert.match(p, /\/yang-pqc-workspace\/git-cache\/[a-f0-9]{16}$/);
  const g = plannedGitCheckoutPath("https://gitlab.com/o/r", "/tmp/wd");
  assert.match(g, /\/yang-pqc-workspace\/git-cache\/[a-f0-9]{16}$/);
});

test("replaceCheckoutDir publishes staging over an existing cache dir", async () => {
  const root = mkdtempSync(join(tmpdir(), "ypqc-git-cache-"));
  const dest = join(root, "299acd0d2d60e5d3");
  const staging = `${dest}.staging`;
  mkdirSync(dest, { recursive: true });
  writeFileSync(join(dest, "old.txt"), "old");
  mkdirSync(staging, { recursive: true });
  writeFileSync(join(staging, "new.txt"), "new");

  await replaceCheckoutDir(staging, dest);

  assert.equal(readFileSync(join(dest, "new.txt"), "utf8"), "new");
  assert.throws(() => readFileSync(join(dest, "old.txt")));
});

test("parseGitScanSource rejects invalid input", () => {
  assert.throws(() => parseGitScanSource(""), /Empty/);
  assert.throws(() => parseGitScanSource("not-a-remote"), /Unsupported/);
  assert.throws(() => parseGitScanSource("https://gitlab.com/only-group"), /Unsupported/);
  assert.throws(() => parseGitScanSource("https://gitlab.example.com/only-group"), /Unsupported/);
});
