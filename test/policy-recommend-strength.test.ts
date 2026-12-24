import assert from "node:assert/strict";
import test from "node:test";
import { bundledPolicyDir } from "../src/paths.js";
import { listPolicyPackIds, loadPolicyPack } from "../src/policy/load.js";

process.env.YANG_PQC_POLICY_DIR = bundledPolicyDir();

function haystack(rule: { id: string; patterns: string[] }): string {
  return `${rule.id}\n${rule.patterns.join("\n")}`;
}

function has(recommend: string[], token: string): boolean {
  return recommend.some((item) => item.includes(token));
}

test("rules never recommend a weaker same-family algorithm", () => {
  for (const packId of listPolicyPackIds()) {
    const { rules } = loadPolicyPack(packId);
    for (const rule of rules) {
      const text = haystack(rule);
      const rec = rule.recommend;

      if (/HS512|sha512|SHA-512/i.test(text)) {
        assert.ok(
          !has(rec, "HS384") || has(rec, "HS512"),
          `${packId}/${rule.id} recommends HS384 for HS512`,
        );
        assert.ok(
          !has(rec, "SHA-384") || has(rec, "SHA-512"),
          `${packId}/${rule.id} recommends SHA-384 for SHA-512`,
        );
      }

      if (/ML-KEM-1024|mlkem1024|Kyber1024/i.test(text)) {
        assert.ok(
          !has(rec, "ML-KEM-768") || has(rec, "ML-KEM-1024"),
          `${packId}/${rule.id} recommends ML-KEM-768 for ML-KEM-1024`,
        );
      }

      if (/P-521|nistp521|secp521r1/i.test(text)) {
        assert.ok(
          !has(rec, "P-384") || has(rec, "P-521") || has(rec, "ML-DSA"),
          `${packId}/${rule.id} recommends P-384 for P-521`,
        );
      }
    }
  }

  const compliance = loadPolicyPack("yyng-pqc-compliance").rules;
  const cert = compliance.find((rule) => rule.id === "tls-x509-classical-key");
  assert.ok(cert);
  assert.ok(!has(cert.recommend, "P-384"), "tls-x509 must not recommend P-384 for stronger cert keys");
});
