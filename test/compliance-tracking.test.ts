import assert from "node:assert/strict";
import test from "node:test";
import { enrichFinding } from "../src/scan/enrich-findings.js";
import { openFinding } from "../src/finding.js";
import { findingFingerprint, findingId } from "../src/fingerprint.js";
import { applyComplianceTrackingDefaults } from "../src/scan/compliance-tracking.js";
import { buildPatternIndex } from "../src/scan/pattern-index.js";
import type { PolicyRule } from "../src/types.js";

function stubFinding(overrides: Partial<Parameters<typeof openFinding>[0]>) {
  const fp = findingFingerprint({
    rule_id: overrides.rule_id ?? "inv-ml-kem",
    source: "code",
    location: { path: "x.ts", line: 1 },
    match: "ML-KEM",
  });
  return openFinding({
    id: findingId(fp),
    source: "code",
    rule_id: "inv-ml-kem",
    location: { path: "src/x.ts", line: 1 },
    post_quantum_impact: "ok",
    nist_status: "allowed",
    policy_violations: [],
    recommended: [],
    priority: "P3",
    severity: "info",
    fingerprint: fp,
    ...overrides,
  });
}

test("applyComplianceTrackingDefaults sets P5 and severity info for inv rules", () => {
  const out = applyComplianceTrackingDefaults(stubFinding({}));
  assert.equal(out.priority, "P5");
  assert.equal(out.severity, "info");
});

test("buildPatternIndex keeps inv- rules even when stale pack used info severity", () => {
  const staleInv: PolicyRule = {
    id: "inv-sha384-plus",
    category: "hash",
    patterns: ["SHA-512"],
    post_quantum: "ok",
    nist_status: "allowed",
    recommend: [],
    policy_violations: [],
    priority: "P3",
    severity: "info",
  };
  const { entries } = buildPatternIndex([staleInv]);
  assert.ok(entries.some((e) => e.rule.id === "inv-sha384-plus"));
});

test("enrichFinding labels compliant inventory as pqc_ready", () => {
  const enriched = enrichFinding(stubFinding({}));
  assert.equal(enriched.pqc_label, "pqc_ready");
  assert.equal(enriched.priority, "P5");
  assert.equal(enriched.severity, "info");
  assert.equal(enriched.status, "compliant");
});