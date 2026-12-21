import assert from "node:assert/strict";
import test from "node:test";
import { countBaseline, verifyAgainstBaseline } from "../src/baseline.js";
import type { CbomFinding } from "../src/types.js";

const f = (fp: string): CbomFinding => ({
  id: `sha384:${fp}`,
  source: "code",
  rule_id: "test",
  location: { path: "a.ts", line: 1 },
  post_quantum_impact: "classical_weak",
  nist_status: "allowed",
  policy_violations: [],
  recommended: [],
  priority: "P2",
  severity: "medium",
  fingerprint: fp,
});

test("baseline verify detects new finding", () => {
  const baseline = countBaseline([f("aa".repeat(48))]);
  const scan = [f("aa".repeat(48)), f("bb".repeat(48))];
  const added = verifyAgainstBaseline(scan, baseline);
  assert.equal(added.length, 1);
});