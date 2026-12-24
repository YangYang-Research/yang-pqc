import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { hasClassicalPkCryptoUsage, isClassicalPkInventoryRule } from "../src/scan/crypto-usage-gate.js";
import { bundledPolicyDir } from "../src/paths.js";
import { runScan } from "../src/scan/index.js";

process.env.YANG_PQC_POLICY_DIR = bundledPolicyDir();

test("isClassicalPkInventoryRule includes ast and plain ids", () => {
  assert.equal(isClassicalPkInventoryRule("nist-rsa-any"), true);
  assert.equal(isClassicalPkInventoryRule("ast.cnsa-classical-pk"), true);
  assert.equal(isClassicalPkInventoryRule("md5-sha1"), false);
});

test("hasClassicalPkCryptoUsage rejects bare RSA type names", () => {
  assert.equal(hasClassicalPkCryptoUsage("type RSAModule struct { N *big.Int }"), false);
  assert.equal(hasClassicalPkCryptoUsage("// supports RSA and ECDSA"), false);
  assert.equal(hasClassicalPkCryptoUsage("rsa.SignPKCS1v15(rand.Reader, key, crypto.SHA256, digest)"), true);
  assert.equal(hasClassicalPkCryptoUsage("x509.ParseCertificate(pem)"), true);
});

test("scan skips bare RSA identifier without crypto gate noise", async () => {
  const dir = mkdtempSync(join(tmpdir(), "yang-pqc-pk-gate-"));
  writeFileSync(
    join(dir, "labels.ts"),
    ["// RSA and ECDSA are mentioned in docs only", "export type LegacyAlg = string;", ""].join("\n"),
  );
  writeFileSync(
    join(dir, "sign.ts"),
    [
      "import { createSign } from 'node:crypto';",
      "export function signRSA(data: Buffer, key: string) {",
      "  return createSign('RSA-SHA256').update(data).sign(key);",
      "}",
      "",
    ].join("\n"),
  );

  const result = await runScan({ root: dir, policyPack: "yyng-default" });
  const labelsPk = result.findings.filter(
    (f) => f.location.path === "labels.ts" && isClassicalPkInventoryRule(f.rule_id),
  );
  assert.equal(labelsPk.length, 0);
  assert.ok(result.findings.some((f) => f.location.path === "sign.ts"));
});