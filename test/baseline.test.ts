import assert from "node:assert/strict";
import test from "node:test";
import {
  findingsEligibleForBaseline,
  markFindingsBaselineStatus,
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
    writeBaseline(path, "yyng-default", [
      { ...f("aa".repeat(48)), status: "resolved" },
    ]);
    const raw = JSON.parse(readFileSync(path, "utf8")) as {
      policy: string;
      version: number;
      slots: unknown[];
    };
    assert.equal(raw.version, 1);
    assert.equal(raw.policy, "yyng-default");
    assert.equal(raw.slots.length, 1);
    const loaded = readBaseline(path);
    assert.equal(loaded.version, 1);
    assert.equal(loaded.policy, "yyng-default");
    assert.equal(loaded.slots.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("writeBaseline stores accepted_risk status_expires_at in v1 slots", () => {
  const dir = mkdtempSync(join(tmpdir(), "ypqc-exp-"));
  try {
    const path = join(dir, "base.json");
    writeBaseline(path, "yyng-default", [
      {
        ...f("ee".repeat(48)),
        status: "accepted_risk",
        status_expires_at: "2030-06-01T00:00:00.000Z",
      },
    ]);
    const loaded = readBaseline(path);
    assert.equal(loaded.slots[0]!.status, "accepted_risk");
    assert.equal(loaded.slots[0]!.status_expires_at, "2030-06-01T00:00:00.000Z");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("findingsEligibleForBaseline keeps resolved, accepted_risk, false_positive, compliant", () => {
  const rows = [
    f("aa".repeat(48)),
    { ...f("bb".repeat(48)), status: "resolved" as const },
    { ...f("cc".repeat(48)), status: "accepted_risk" as const },
    { ...f("dd".repeat(48)), status: "false_positive" as const },
    { ...f("ee".repeat(48)), status: "compliant" as const },
    { ...f("ff".repeat(48)), status: "in_progress" as const },
  ];
  const eligible = findingsEligibleForBaseline(rows);
  assert.equal(eligible.length, 4);
  assert.equal(eligible[0]!.status, "resolved");
  assert.equal(eligible[1]!.status, "accepted_risk");
  assert.equal(eligible[2]!.status, "false_positive");
  assert.equal(eligible[3]!.status, "compliant");
});

test("baseline verify waives compliant inventory slots", () => {
  const fp = "ff".repeat(48);
  const finding = { ...f(fp), status: "compliant" as const };
  const slots = [
    {
      path: finding.location.path,
      fingerprint: fp,
      status: "compliant" as const,
    },
  ];
  const added = verifyAgainstBaseline([finding], slots);
  assert.equal(added.length, 0);
});

test("baseline verify detects new finding not covered by waiver slots", () => {
  const fpA = "aa".repeat(48);
  const findingA = f(fpA);
  const slots = [
    {
      path: findingA.location.path,
      fingerprint: fpA,
      status: "false_positive" as const,
    },
  ];
  const scan = [findingA, f("bb".repeat(48))];
  const added = verifyAgainstBaseline(scan, slots);
  assert.equal(added.length, 1);
  assert.equal(added[0]!.fingerprint, "bb".repeat(48));
});

test("resolved baseline slot fails verify when finding still appears in scan", () => {
  const fp = "aa".repeat(48);
  const finding = f(fp);
  const slots = [
    { path: finding.location.path, fingerprint: fp, status: "resolved" as const },
  ];
  assert.equal(verifyAgainstBaseline([finding], slots).length, 1);
  assert.deepEqual(markFindingsBaselineStatus([finding], slots), [false]);
});

test("resolved baseline passes verify when finding no longer in scan", () => {
  const slots = [
    {
      path: "a.ts",
      fingerprint: "aa".repeat(48),
      status: "resolved" as const,
    },
  ];
  assert.equal(verifyAgainstBaseline([], slots).length, 0);
});

test("expired accepted_risk slot does not satisfy verify", () => {
  const fp = "aa".repeat(48);
  const finding = f(fp);
  const slots = [
    {
      path: finding.location.path,
      fingerprint: fp,
      status: "accepted_risk" as const,
      status_expires_at: "2020-01-01T00:00:00.000Z",
    },
  ];
  const at = new Date("2026-01-01T00:00:00.000Z");
  const added = verifyAgainstBaseline([finding], slots, at);
  assert.equal(added.length, 1);
  const marks = markFindingsBaselineStatus([finding], slots, at);
  assert.deepEqual(marks, [false]);
});

test("accepted_risk before expiry still matches baseline", () => {
  const fp = "cc".repeat(48);
  const finding = f(fp);
  const slots = [
    {
      path: finding.location.path,
      fingerprint: fp,
      status: "accepted_risk" as const,
      status_expires_at: "2030-01-01T00:00:00.000Z",
    },
  ];
  const at = new Date("2026-01-01T00:00:00.000Z");
  assert.equal(verifyAgainstBaseline([finding], slots, at).length, 0);
});

test("readScanReport accepts schema_version 2", () => {
  const dir = mkdtempSync(join(tmpdir(), "ypqc-report-"));
  try {
    const path = join(dir, "report.json");
    const report: ScanResult = {
      schema_version: 2,
      tool: { name: "yang-pqc", version: "0.0.0" },
      scanned_at: "2026-01-01T00:00:00.000Z",
      duration_ms: 1,
      target: { path: ".", url: null },
      policy_pack: "yyng-default",
      summary: {
        total: 1,
        by_priority: { P1: 0, P2: 1, P3: 0, P4: 0, P5: 0 },
        by_source: { code: 1, dependency: 0, config: 0, cert: 0 },
        shor_broken: 0,
      },
      findings: [f("cc".repeat(48))],
    };
    writeFileSync(path, JSON.stringify(report));
    const loaded = readScanReport(path);
    assert.equal(loaded.policy_pack, "yyng-default");
    assert.equal(loaded.findings.length, 1);
    assert.deepEqual(loaded.target, { path: ".", url: null });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});