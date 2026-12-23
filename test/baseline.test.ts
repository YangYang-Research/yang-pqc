import assert from "node:assert/strict";
import test from "node:test";
import {
  countBaseline,
  readBaseline,
  readScanReport,
  verifyAgainstBaseline,
  writeBaseline,
} from "../src/baseline.js";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { CbomFinding, ScanResult } from "../src/types.js";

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
  found: "2026-01-01T00:00:00.000Z",
  status: "open",
});

test("writeBaseline embeds policy", () => {
  const dir = mkdtempSync(join(tmpdir(), "ypqc-base-"));
  try {
    const path = join(dir, "base.json");
    writeBaseline(path, "yyng-default", [f("aa".repeat(48))]);
    const raw = JSON.parse(readFileSync(path, "utf8")) as { policy: string; version: number };
    assert.equal(raw.version, 1);
    assert.equal(raw.policy, "yyng-default");
    const loaded = readBaseline(path);
    assert.equal(loaded.policy, "yyng-default");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("baseline verify detects new finding", () => {
  const baseline = countBaseline([f("aa".repeat(48))]);
  const scan = [f("aa".repeat(48)), f("bb".repeat(48))];
  const added = verifyAgainstBaseline(scan, baseline);
  assert.equal(added.length, 1);
});

test("readScanReport accepts schema_version 1", () => {
  const dir = mkdtempSync(join(tmpdir(), "ypqc-report-"));
  try {
    const path = join(dir, "report.json");
    const report: ScanResult = {
      schema_version: 1,
      tool: { name: "yang-pqc", version: "0.0.0" },
      scanned_at: "2026-01-01T00:00:00.000Z",
      duration_ms: 1,
      root: ".",
      policy_pack: "yyng-default",
      summary: {
        total: 1,
        by_priority: { P1: 0, P2: 1, P3: 0 },
        by_source: { code: 1, dependency: 0, config: 0, cert: 0 },
        shor_broken: 0,
      },
      findings: [f("cc".repeat(48))],
    };
    writeFileSync(path, JSON.stringify(report));
    const loaded = readScanReport(path);
    assert.equal(loaded.policy_pack, "yyng-default");
    assert.equal(loaded.findings.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});