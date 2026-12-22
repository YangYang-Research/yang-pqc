import assert from "node:assert/strict";
import test from "node:test";
import { mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildScanInventory } from "../src/scan/inventory.js";
import { SKIP_DIR_NAMES } from "../src/scan/io.js";

test("discovery skips test directory names", () => {
  const skippedDots = [
    "tests",
    "Tests",
    "test",
    "__tests__",
    ".cursor",
    ".vscode",
    ".idea",
    ".agents",
    ".claude",
    ".cache",
    ".wrangler",
    ".cloudflare",
    ".pnpm",
    ".open-next",
    ".venv",
    ".terraform",
    ".husky",
  ];
  for (const name of skippedDots) {
    assert.ok(SKIP_DIR_NAMES.has(name), name);
  }
});

test("buildScanInventory does not index files under tests folders", async () => {
  const dir = mkdtempSync(join(tmpdir(), "yang-pqc-walk-"));
  writeFileSync(join(dir, "app.ts"), "export const x = 1;\n");
  mkdirSync(join(dir, "tests"));
  writeFileSync(join(dir, "tests", "app.spec.ts"), 'const alg = "HS256";\n');
  mkdirSync(join(dir, "Sources"), { recursive: true });
  mkdirSync(join(dir, "Sources", "Tests"));
  writeFileSync(join(dir, "Sources", "Tests", "Fixture.swift"), 'const alg = "HS256";\n');
  mkdirSync(join(dir, "__tests__"));
  writeFileSync(join(dir, "__tests__", "x.test.ts"), 'const alg = "HS256";\n');
  mkdirSync(join(dir, "test"));
  writeFileSync(join(dir, "test", "legacy.test.js"), 'const alg = "HS256";\n');
  mkdirSync(join(dir, ".cursor"));
  writeFileSync(join(dir, ".cursor", "rules.mdc"), 'HS256\n');

  const inventory = await buildScanInventory(dir, 8);
  const rels = inventory.codePaths.map((p) => p.slice(dir.length + 1).replaceAll("\\", "/"));
  assert.deepEqual(rels, ["app.ts"]);
});

test("buildScanInventory does not follow directory symlinks outside scan root", async () => {
  const dir = mkdtempSync(join(tmpdir(), "yang-pqc-symlink-"));
  const outside = mkdtempSync(join(tmpdir(), "yang-pqc-outside-"));
  writeFileSync(join(dir, "app.ts"), "export const x = 1;\n");
  writeFileSync(join(outside, "leak.ts"), 'const alg = "HS256";\n');
  symlinkSync(outside, join(dir, "vendor-link"));

  const inventory = await buildScanInventory(dir, 8);
  const rels = inventory.codePaths.map((p) => p.slice(dir.length + 1).replaceAll("\\", "/"));
  assert.deepEqual(rels, ["app.ts"]);
});