import assert from "node:assert/strict";
import { test } from "node:test";
import { formatScanSummary, scanResultStatus } from "../src/cli/scan-ui.js";
import type { CbomFinding, ScanResult, ScanSummary } from "../src/types.js";

const emptySummary = (): ScanSummary => ({
  total: 0,
  by_priority: { P1: 0, P2: 0, P3: 0, P4: 0, P5: 0 },
  by_source: { code: 0, dependency: 0, config: 0, cert: 0 },
  shor_broken: 0,
});

const stubResult = (summary: ScanSummary): ScanResult => ({
  schema_version: 2,
  tool: { name: "yang-pqc", version: "0.0.0" },
  scanned_at: "2026-01-01T00:00:00.000Z",
  duration_ms: 12_345,
  target: { path: "/tmp", url: null },
  policy_pack: "yyng-default",
  summary,
  findings: [],
});

test("scanResultStatus pass when no findings", () => {
  assert.deepEqual(scanResultStatus(emptySummary()), { kind: "pass", label: "Pass" });
});

test("scanResultStatus fail when any P1", () => {
  const s = { ...emptySummary(), total: 3, by_priority: { P1: 1, P2: 2, P3: 0, P4: 0, P5: 0 } };
  assert.deepEqual(scanResultStatus(s), { kind: "fail", label: "Fail" });
});

test("scanResultStatus review when P2/P3 only", () => {
  const s = { ...emptySummary(), total: 2, by_priority: { P1: 0, P2: 2, P3: 0, P4: 0, P5: 0 } };
  assert.deepEqual(scanResultStatus(s), { kind: "review", label: "Review" });
});

test("formatScanSummary renders findings table not metric rollup", () => {
  const finding: CbomFinding = {
    id: "x",
    source: "code",
    rule_id: "ecdsa-p256",
    algorithm: "ECDSA P-256",
    location: { path: "pkg/foo.ts", line: 3 },
    post_quantum_impact: "shor_broken",
    nist_status: "transition",
    policy_violations: [],
    recommended: ["ML-DSA-65"],
    priority: "P1",
    severity: "high",
    fingerprint: "fp",
    found: "2026-01-01T00:00:00.000Z",
    status: "open",
  };
  const summary: ScanSummary = {
    total: 1,
    by_priority: { P1: 1, P2: 0, P3: 0, P4: 0, P5: 0 },
    by_source: { code: 1, dependency: 0, config: 0, cert: 0 },
    shor_broken: 1,
  };
  const out = formatScanSummary({
    ...stubResult(summary),
    findings: [finding],
    target: { path: "/repo", url: null },
  });
  assert.match(out, /^\s{2}\[FAIL\] Fail - 1 finding/m);
  assert.match(out, /ECDSA P-256/);
  assert.match(out, /foo\.ts:3/);
  assert.doesNotMatch(out, /Metric\s+Count/);
  assert.doesNotMatch(out, /Done —/);
  assert.match(out, /12\.3s/);
});