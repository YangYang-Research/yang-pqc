import assert from "node:assert/strict";
import test from "node:test";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { loadPolicyPack } from "../src/policy/load.js";
import { buildScanInventory } from "../src/scan/inventory.js";
import { ScanFileStore } from "../src/scan/file-store.js";
import { scanAst } from "../src/scan/ast.js";

test("AST flags dynamic Cipher.getInstance without string literal", async () => {
  const dir = mkdtempSync(join(tmpdir(), "yang-pqc-jvm-ast-"));
  writeFileSync(
    join(dir, "Crypto.kt"),
    "import javax.crypto.Cipher\nval algorithm = \"AES/CBC/PKCS5Padding\"\nfun enc() = Cipher.getInstance(algorithm)\n",
  );
  const inventory = await buildScanInventory(dir, 4);
  const { rules } = loadPolicyPack("yyng-default");
  const store = new ScanFileStore();
  const findings = await scanAst(inventory, rules, store, undefined, { codePathsWithRgHits: new Set() });
  assert.ok(
    findings.some((f) => f.rule_id === "ast.jvm-crypto-getinstance"),
    findings.map((f) => f.rule_id).join(", "),
  );
});