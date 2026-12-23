import assert from "node:assert/strict";
import { test } from "node:test";
import { formatFindingsTable, formatVerifyFindingsTable } from "../src/cli/findings-table.js";
import type { CbomFinding } from "../src/types.js";

const stubFinding = (over: Partial<CbomFinding> = {}): CbomFinding => ({
  id: "id",
  source: "code",
  rule_id: "rsa-2048",
  location: { path: "src/a.ts", line: 10 },
  post_quantum_impact: "shor_broken",
  nist_status: "deprecated",
  policy_violations: ["yyng.rsa.min_bits"],
  recommended: ["ML-DSA-65"],
  priority: "P1",
  severity: "high",
  fingerprint: "fp",
  found: "2026-01-01T00:00:00.000Z",
  status: "open",
  ...over,
});

test("formatFindingsTable lists finding columns", () => {
  const out = formatFindingsTable([stubFinding()], { scanRoot: "/repo" }).text;
  assert.match(out, /Priority\s+Severity\s+Location/);
  assert.match(out, /P1\s+high/);
  assert.match(out, /src\/a\.ts:10/);
  assert.match(out, /yyng\.rsa\.min_bits/);
  assert.match(out, /ML-DSA-65/);
});

test("formatFindingsTable sorts P1 before P2", () => {
  const out = formatFindingsTable(
    [
      stubFinding({ priority: "P2", location: { path: "z.ts", line: 1 } }),
      stubFinding({ priority: "P1", location: { path: "a.ts", line: 1 } }),
    ],
    { scanRoot: "/repo" },
  ).text;
  const lines = out.split("\n").filter((l) => l.includes(".ts"));
  assert.equal(lines.length, 2);
  assert.match(lines[0]!, /P1/);
  assert.match(lines[1]!, /P2/);
});

test("formatFindingsTable omits Package column when requested", () => {
  const out = formatFindingsTable([stubFinding()], {
    scanRoot: "/repo",
    includePackageColumn: false,
  }).text;
  assert.doesNotMatch(out, /Package/);
  assert.match(out, /Recommended/);
});

test("formatFindingsTable truncates with maxRows", () => {
  const rows = Array.from({ length: 5 }, (_, i) =>
    stubFinding({ location: { path: `f${i}.ts`, line: 1 } }),
  );
  const { text, shown, omitted, total } = formatFindingsTable(rows, {
    scanRoot: "/repo",
    maxRows: 2,
  });
  assert.equal(shown, 2);
  assert.equal(omitted, 3);
  assert.equal(total, 5);
  assert.match(text, /\+3 more findings/);
});

test("formatVerifyFindingsTable lists baseline column", () => {
  const a = stubFinding({ algorithm: "HS256", fingerprint: "fp-a" });
  const b = stubFinding({
    priority: "P2",
    severity: "medium",
    location: { path: "src/b.ts", line: 2 },
    algorithm: "RS256",
    fingerprint: "fp-b",
  });
  const out = formatVerifyFindingsTable(
    [a, b],
    [
      { in_baseline: true, disposition: "false_positive" },
      { in_baseline: false, disposition: null },
    ],
    { scanRoot: "/repo" },
  ).text;
  assert.match(out, /Priority\s+Severity\s+Status\s+Location\s+Algorithm\s+Baseline/);
  assert.match(out, /false_positive/);
  assert.match(out, /HS256/);
  assert.match(out, /RS256/);
  assert.match(out, /✓/);
  assert.match(out, /✗/);
});