import assert from "node:assert/strict";
import test from "node:test";
import { classifyPathScope } from "../src/scan/source-scope.js";
import { enrichFinding } from "../src/scan/enrich-findings.js";
import { openFinding } from "../src/finding.js";
import { findingFingerprint, findingId } from "../src/fingerprint.js";

test("classifyPathScope detects test and vendored paths", () => {
  assert.equal(classifyPathScope("src/auth/jwt.ts"), "source");
  assert.equal(classifyPathScope("tests/unit/jwt.test.ts"), "test");
  assert.equal(classifyPathScope("node_modules/foo/index.js"), "vendored");
});

test("enrichFinding attaches label and scope", () => {
  const fp = findingFingerprint({
    rule_id: "jwt-hs256-weak",
    source: "code",
    location: { path: "app.js", line: 1 },
    match: "HS256",
  });
  const base = openFinding({
    id: findingId(fp),
    source: "code",
    rule_id: "jwt-hs256-weak",
    location: { path: "tests/unit/app.js", line: 1 },
    post_quantum_impact: "grover_weakened",
    nist_status: "deprecated",
    policy_violations: ["yyng.jwt.hs256"],
    recommended: ["RS256"],
    priority: "P2",
    severity: "medium",
    fingerprint: fp,
  });
  const enriched = enrichFinding(base);
  assert.equal(enriched.source_scope, "test");
  assert.ok(enriched.pqc_label === "review" || enriched.pqc_label === "vulnerable");
});