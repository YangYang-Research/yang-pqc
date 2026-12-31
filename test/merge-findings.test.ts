import assert from "node:assert/strict";
import test from "node:test";
import { bundledPolicyDir } from "../src/paths.js";
import { loadRulePackOwners } from "../src/policy/load.js";
import { openFinding } from "../src/finding.js";
import { mergeCrossPolicyFindings } from "../src/scan/merge-findings.js";
import type { CbomFinding } from "../src/types.js";

process.env.YANG_PQC_POLICY_DIR = bundledPolicyDir();

function base(partial: Partial<CbomFinding> & Pick<CbomFinding, "rule_id">): CbomFinding {
  return openFinding({
    id: "x",
    source: "code",
    rule_id: partial.rule_id,
    algorithm: "SHA-1",
    location: { path: "src/sha1.c", line: 10, snippet: "SHA1_Init()" },
    post_quantum_impact: "classical_weak",
    nist_status: "disallowed",
    policy_violations: [`${partial.rule_id}.violation`],
    recommended: ["SHA-384"],
    priority: "P1",
    severity: "critical",
    fingerprint: partial.rule_id.padEnd(96, "a").slice(0, 96),
    ...partial,
  });
}

test("mergeCrossPolicyFindings rolls SHA-1 pack quartet into one row with policies", () => {
  const owners = loadRulePackOwners();
  const group = [
    base({ rule_id: "md5-sha1", policy_violations: ["yyng.hash.md5"] }),
    base({ rule_id: "nist-sha1-disallowed", policy_violations: ["nist.sha1"] }),
    base({ rule_id: "nist8547-sha1", policy_violations: ["nist8547.hash.sha1_disallowed"] }),
    base({ rule_id: "sp131a-sha1", policy_violations: ["sp800131a.hash.sha1_disallowed"] }),
  ];
  const merged = mergeCrossPolicyFindings(group, owners);
  assert.equal(merged.length, 1);
  const row = merged[0]!;
  assert.ok((row.policies?.length ?? 0) >= 3);
});

test("mergeCrossPolicyFindings rolls classical-PK packs into one row", () => {
  const owners = loadRulePackOwners();
  const loc = { path: "tls.go", line: 40, snippet: "rsa.SignPKCS1v15" };
  const merged = mergeCrossPolicyFindings(
    [
      base({ rule_id: "nist-rsa-any", location: loc }),
      base({ rule_id: "cnsa-classical-pk", location: loc, priority: "P2" }),
      base({ rule_id: "nist8547-rsa-pk", location: loc }),
    ],
    owners,
  );
  assert.equal(merged.length, 1);
  assert.ok((merged[0]!.policies?.length ?? 0) >= 2);
  assert.equal(merged[0]!.location.path, "tls.go");
});

test("mergeCrossPolicyFindings keeps P5 inventory separate from risk on same line", () => {
  const owners = loadRulePackOwners();
  const loc = { path: "crypto.go", line: 12, snippet: "SHA-512 + RSA" };
  const merged = mergeCrossPolicyFindings(
    [
      base({
        rule_id: "inv-sha384-plus",
        location: loc,
        priority: "P5",
        severity: "info",
        post_quantum_impact: "ok",
        nist_status: "allowed",
        algorithm: "SHA-512",
      }),
      base({ rule_id: "nist-rsa-any", location: loc }),
    ],
    owners,
  );
  assert.equal(merged.length, 2);
  const inv = merged.find((f) => f.rule_id === "inv-sha384-plus");
  assert.equal(inv?.priority, "P5");
  assert.equal(inv?.severity, "info");
});

test("mergeCrossPolicyFindings keeps P5 when ast and regex inventory hit same line", () => {
  const owners = loadRulePackOwners();
  const loc = { path: "pay.ts", line: 189, snippet: '"SHA-512"' };
  const merged = mergeCrossPolicyFindings(
    [
      base({
        rule_id: "ast.inv-sha384-plus",
        location: loc,
        priority: "P5",
        severity: "info",
        post_quantum_impact: "ok",
        nist_status: "allowed",
        policy_violations: [],
        recommended: [],
        algorithm: "SHA-512",
      }),
      base({
        rule_id: "inv-sha384-plus",
        location: loc,
        priority: "P5",
        severity: "info",
        post_quantum_impact: "ok",
        nist_status: "allowed",
        policy_violations: [],
        recommended: [],
        algorithm: "SHA-512",
      }),
    ],
    owners,
  );
  assert.equal(merged.length, 1);
  assert.equal(merged[0]!.priority, "P5");
  assert.equal(merged[0]!.severity, "info");
});