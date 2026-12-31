import assert from "node:assert/strict";
import test from "node:test";
import { canonicalPriorityFromFinding } from "../src/priority.js";
import { openFinding } from "../src/finding.js";
import { findingFingerprint, findingId } from "../src/fingerprint.js";

function stub(partial: Partial<Parameters<typeof openFinding>[0]> & { severity?: string }) {
  const fp = findingFingerprint({
    rule_id: partial.rule_id ?? "r",
    source: "code",
    location: { path: "a.ts", line: 1 },
    match: "x",
  });
  return openFinding({
    id: findingId(fp),
    source: "code",
    rule_id: "r",
    location: { path: "a.ts", line: 1 },
    post_quantum_impact: "shor_broken",
    nist_status: "disallowed",
    policy_violations: [],
    recommended: [],
    priority: "P2",
    severity: "medium",
    fingerprint: fp,
    ...partial,
  });
}

test("canonicalPriorityFromFinding keeps pack priority (not severity)", () => {
  assert.equal(
    canonicalPriorityFromFinding(stub({ priority: "P1", severity: "medium" })),
    "P1",
  );
  assert.equal(
    canonicalPriorityFromFinding(stub({ priority: "P3", severity: "critical" })),
    "P3",
  );
});

test("canonicalPriorityFromFinding uses P5 for inv inventory", () => {
  assert.equal(
    canonicalPriorityFromFinding(
      stub({ rule_id: "inv-ml-kem", severity: "info", post_quantum_impact: "ok" }),
    ),
    "P5",
  );
});