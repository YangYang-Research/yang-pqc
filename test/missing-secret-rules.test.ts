import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { bundledPolicyDir } from "../src/paths.js";
import { runScan } from "../src/scan/index.js";

process.env.YANG_PQC_POLICY_DIR = bundledPolicyDir();

const HMAC_64 = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

function ruleIds(findings: { rule_id: string; location: { path: string } }[], path: string): string[] {
  return findings.filter((f) => f.location.path === path).map((f) => f.rule_id);
}

test("missing detectors catch SPKI keys, short HMAC, config defaults, and client_secret", async () => {
  const dir = mkdtempSync(join(tmpdir(), "yang-pqc-missing-rules-"));
  writeFileSync(
    join(dir, "application.yml"),
    [
      "jwt:",
      "  public-key: MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8Afixture",
      "  ec-key: MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEfixture",
      "  ed-key: MCowBQYDK2VuAyEAfixture",
      "  pem: |",
      "    -----BEGIN PUBLIC KEY-----",
      "    fixture",
      "    -----END PUBLIC KEY-----",
      "sig: ${SIG_SECRET_KEY:SldUUfakeDefaultSecretValue}",
      "issuer: ${ISSUER_URL:https://example.com/very/long/default/path}",
      "",
    ].join("\n"),
  );
  writeFileSync(
    join(dir, "SchedulerSecurityHelper.java"),
    [
      'Keys.hmacShaKeyFor("short-secret".getBytes());',
      `Keys.hmacShaKeyFor("${HMAC_64}".getBytes());`,
      "Jwts.builder().signWith(signingKey);",
      "",
    ].join("\n"),
  );
  writeFileSync(
    join(dir, "oauth.md"),
    "client_secret: abcdefghijklmnopqrstuvwxyz\nRotate the client secret in the console.\n",
  );
  writeFileSync(join(dir, "notes.md"), "Use RSA and SHA-256 only as a migration note.\n");

  const result = await runScan({ root: dir, policyPack: "yyng-pqc-compliance" });

  assert.ok(ruleIds(result.findings, "application.yml").includes("rsa-classical"));
  assert.ok(ruleIds(result.findings, "application.yml").includes("ecdsa-ecdh-kex"));
  assert.ok(ruleIds(result.findings, "application.yml").includes("x25519-x448-classical-kex"));
  assert.ok(ruleIds(result.findings, "application.yml").includes("asymmetric-pkcs8-pem"));
  assert.ok(ruleIds(result.findings, "application.yml").includes("config-secret-default"));
  assert.equal(
    result.findings.some((f) => f.location.path === "application.yml" && f.algorithm === "ISSUER_URL default"),
    false,
  );

  const hmac = result.findings.filter((f) => f.rule_id === "jwt-hmac-short-key");
  assert.equal(hmac.length, 1);
  assert.equal(hmac[0]?.location.line, 1);

  assert.deepEqual(ruleIds(result.findings, "oauth.md"), ["secret-client-secret"]);
  assert.equal(
    result.findings.some((f) => f.location.path === "notes.md"),
    false,
  );
  assert.equal(
    result.findings.some((f) => f.location.snippet?.includes("abcdefghijklmnopqrstuvwxyz")),
    false,
  );
});
