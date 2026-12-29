import assert from "node:assert/strict";
import test from "node:test";
import { buildKeyProfile, gradeEcCurve, gradeRsa } from "../src/scan/key-profile.js";
import { compliancePostureForFinding } from "../src/scan/compliance-posture.js";
import { openFinding } from "../src/finding.js";
import { findingFingerprint, findingId } from "../src/fingerprint.js";

test("buildKeyProfile grades RSA and P-256", () => {
  const rsa = buildKeyProfile({ keyType: "rsa", bits: 2048 });
  assert.equal(rsa.label, "RSA-2048");
  assert.equal(rsa.grade, "weak");
  const ec = buildKeyProfile({ keyType: "ec", namedCurve: "prime256v1" });
  assert.equal(ec.label, "ECDSA P-256");
  assert.equal(gradeEcCurve("prime256v1"), "weak");
  assert.equal(gradeRsa(4096), "adequate");
});

test("compliancePostureForFinding maps PP-26 tier A", () => {
  const fp = findingFingerprint({
    rule_id: "pp26-rsa-2048",
    source: "cert",
    location: { path: "k.pem", line: 1 },
    match: "RSA-2048",
  });
  const f = openFinding({
    id: findingId(fp),
    source: "cert",
    rule_id: "pp26-rsa-2048",
    location: { path: "k.pem", line: 1 },
    post_quantum_impact: "shor_broken",
    nist_status: "transition",
    policy_violations: ["pp26.tier_a_rsa_2048"],
    recommended: [],
    priority: "P1",
    severity: "high",
    fingerprint: fp,
    key_profile: { kind: "rsa", label: "RSA-2048", grade: "weak", bits: 2048 },
  });
  assert.equal(compliancePostureForFinding(f), "exposed");
});