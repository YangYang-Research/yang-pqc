import assert from "node:assert/strict";
import { test } from "node:test";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildScanInventory } from "../src/scan/inventory.js";
import { parseExcludeCliArgs, pathMatchesExclude } from "../src/scan/exclude-match.js";
import { collectExcludeGlobs } from "../src/cli/exclude-flags.js";

test("pathMatchesExclude supports plain segments and globs", () => {
  assert.ok(pathMatchesExclude("vendor/lib/a.js", "vendor"));
  assert.ok(pathMatchesExclude("src/vendor/x.ts", "**/vendor/**"));
  assert.ok(!pathMatchesExclude("src/a.ts", "vendor"));
  assert.ok(pathMatchesExclude("legacy/pkg/foo.kt", "legacy/**"));
});

test("parseExcludeCliArgs splits commas", () => {
  assert.deepEqual(parseExcludeCliArgs(["vendor, legacy", "foo"]), ["vendor", "legacy", "foo"]);
});

test("collectExcludeGlobs merges repeated flags", () => {
  const flags = new Map<string, string | string[]>([
    ["exclude", ["yang-deepseek-harness", "vendor/**"]],
  ]);
  assert.deepEqual(collectExcludeGlobs(flags), ["yang-deepseek-harness", "vendor/**"]);
});

test("buildScanInventory honors --exclude subtree", async () => {
  const dir = mkdtempSync(join(tmpdir(), "yang-pqc-excl-"));
  writeFileSync(join(dir, "root.ts"), 'const x = "HS256"\n');
  mkdirSync(join(dir, "skip-me"), { recursive: true });
  writeFileSync(join(dir, "skip-me", "inner.ts"), 'const x = "HS256"\n');

  const all = await buildScanInventory(dir, 4);
  assert.ok(all.codePaths.some((p) => p.endsWith("root.ts")));
  assert.ok(all.codePaths.some((p) => p.endsWith("inner.ts")));

  const cut = await buildScanInventory(dir, 4, undefined, ["skip-me"]);
  assert.ok(cut.codePaths.some((p) => p.endsWith("root.ts")));
  assert.ok(!cut.codePaths.some((p) => p.includes("skip-me")));
});