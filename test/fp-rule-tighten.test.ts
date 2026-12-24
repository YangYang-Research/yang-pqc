import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { bundledPolicyDir } from "../src/paths.js";
import { loadDependencyCatalog, loadPolicyPack } from "../src/policy/load.js";
import { scanNpmManifestAtFile } from "../src/scan/deps.js";
import { ScanFileStore } from "../src/scan/file-store.js";
import { buildPatternIndex, rulesMatchingLine } from "../src/scan/pattern-index.js";

process.env.YANG_PQC_POLICY_DIR = bundledPolicyDir();

test("cnsa SHA256 pattern ignores package names like js-sha256", () => {
  const rule = loadPolicyPack("cnsa-2.0").rules.find((r) => r.id === "cnsa-hash-not-sha384");
  assert.ok(rule);
  const { entries } = buildPatternIndex([rule]);
  assert.equal(rulesMatchingLine('"js-sha256",', entries).length, 0);
  assert.equal(rulesMatchingLine("SHA256.Create()", entries).length, 1);
});

test("sha512 pattern ignores SCRAM-SHA-512 mechanism names", () => {
  const rule = loadPolicyPack("yyng-pqc-compliance").rules.find((r) => r.id === "hash-sha512-internal");
  assert.ok(rule);
  const pattern = rule.patterns.find((p) => p.includes("[^A-Za-z0-9_-])SHA-512"));
  assert.ok(pattern);
  const re = new RegExp(pattern, "i");
  assert.equal(re.test("sasl.mechanism: SCRAM-SHA-512"), false);
  assert.equal(re.test("digest: SHA-512"), true);
});

test("jwt-decode is not reported as a JWT crypto dependency", () => {
  const dir = mkdtempSync(join(tmpdir(), "ypqc-jwt-decode-"));
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "package.json"),
    JSON.stringify({ name: "app", dependencies: { "jwt-decode": "4.0.0", jsonwebtoken: "9.0.0" } }),
  );
  writeFileSync(
    join(dir, "package-lock.json"),
    JSON.stringify({
      name: "app",
      lockfileVersion: 3,
      packages: {
        "": { dependencies: { "jwt-decode": "4.0.0", jsonwebtoken: "9.0.0" } },
        "node_modules/jwt-decode": { version: "4.0.0" },
        "node_modules/jsonwebtoken": { version: "9.0.0" },
      },
    }),
  );
  const findings = scanNpmManifestAtFile(dir, join(dir, "package.json"), new ScanFileStore(), loadDependencyCatalog());
  assert.equal(findings.some((f) => f.package?.name === "jwt-decode"), false);
  assert.equal(findings.some((f) => f.package?.name === "jsonwebtoken"), true);
});
