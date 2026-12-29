import assert from "node:assert/strict";
import test from "node:test";
import { openFinding } from "../src/finding.js";
import { findingFingerprint, findingId } from "../src/fingerprint.js";
import {
  buildUnresolvedDynamicSummary,
  isUnresolvedDynamicFinding,
} from "../src/scan/dynamic-crypto.js";
import { enrichFinding, buildScanSummary } from "../src/scan/enrich-findings.js";
import { derivePqcLabel } from "../src/scan/pqc-label.js";

function baseFinding(ruleId: string, notes?: string) {
  const fp = findingFingerprint({
    rule_id: ruleId,
    source: "code",
    location: { path: "a.ts", line: 1 },
    match: "x",
  });
  return openFinding({
    id: findingId(fp),
    source: "code",
    rule_id: ruleId,
    location: { path: "a.ts", line: 1 },
    post_quantum_impact: "grover_weakened",
    nist_status: "transition",
    policy_violations: ["yyng.ast.dynamic_algorithm"],
    recommended: ["pin alg"],
    priority: "P2",
    severity: "high",
    fingerprint: fp,
    notes,
  });
}

test("dynamic findings label unresolved and summary metric", () => {
  const dyn = enrichFinding(baseFinding("ast.js-crypto-dynamic", "dynamic_algorithm"));
  assert.equal(derivePqcLabel(dyn), "unresolved");
  assert.ok(isUnresolvedDynamicFinding(dyn));
  const tls = baseFinding("tls-probe-inconclusive", "inconclusive probe");
  assert.ok(!isUnresolvedDynamicFinding(tls));
  const summary = buildScanSummary([dyn, tls]);
  assert.equal(summary.unresolved_dynamic?.total, 1);
  assert.equal(summary.unresolved_dynamic?.by_ast?.javascript, 1);
});

test("buildUnresolvedDynamicSummary empty when no dynamic", () => {
  assert.equal(buildUnresolvedDynamicSummary([]), undefined);
});