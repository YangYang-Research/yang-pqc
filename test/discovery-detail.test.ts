import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { astSupportedCodeCount } from "../src/scan/ast.js";
import { buildScanInventory } from "../src/scan/inventory.js";

function discoveryDetail(inventory: Awaited<ReturnType<typeof buildScanInventory>>): string {
  return `code ${inventory.codePaths.length}, config ${inventory.configPaths.length}, keys ${inventory.keyPaths.length}, dependency ${inventory.depManifestPaths.length}, ast ${astSupportedCodeCount(inventory.codePaths)}`;
}

test("discovery detail uses dependency and ast not npm/go/tsconfig", async () => {
  const dir = mkdtempSync(join(tmpdir(), "yang-pqc-discovery-"));
  writeFileSync(join(dir, "auth.ts"), 'const alg = "HS256";\n');
  writeFileSync(join(dir, "package.json"), '{"name":"x","dependencies":{}}\n');
  writeFileSync(join(dir, "tsconfig.json"), '{"compilerOptions":{}}\n');

  const inventory = await buildScanInventory(dir, 4);
  const detail = discoveryDetail(inventory);

  assert.match(detail, /\bast 1\b/);
  assert.match(detail, /\bdependency 1\b/);
  assert.doesNotMatch(detail, /\btsconfig\b/);
  assert.doesNotMatch(detail, /\bnpm\b/);
  assert.doesNotMatch(detail, /\bgo\b/);
});