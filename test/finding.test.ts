import assert from "node:assert/strict";
import { test } from "node:test";

import { openFinding } from "../src/finding.js";

test("openFinding sets found ISO timestamp when omitted", () => {
  const f = openFinding({
    id: "id",
    source: "code",
    rule_id: "test",
    location: { path: "a.ts", line: 1 },
    post_quantum_impact: "classical_weak",
    nist_status: "allowed",
    policy_violations: [],
    recommended: [],
    priority: "P2",
    severity: "medium",
    fingerprint: "fp",
  });
  assert.equal(f.status, "open");
  assert.ok(f.found);
  assert.ok(!Number.isNaN(Date.parse(f.found)));
});

test("openFinding preserves explicit found", () => {
  const found = "2025-06-15T12:00:00.000Z";
  const f = openFinding({
    id: "id",
    source: "code",
    rule_id: "test",
    location: { path: "a.ts", line: 1 },
    post_quantum_impact: "classical_weak",
    nist_status: "allowed",
    policy_violations: [],
    recommended: [],
    priority: "P2",
    severity: "medium",
    fingerprint: "fp",
    found,
  });
  assert.equal(f.found, found);
});