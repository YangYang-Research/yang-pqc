import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import type { ScanResult } from "../src/types.js";
import { openWebDb } from "../src/web/db.js";
import { portfolioDashboardSummary } from "../src/web/dashboard-summary.js";
import { importScanResultJson } from "../src/web/import-cbom.js";
import { createProject } from "../src/web/projects.js";

test("portfolioDashboardSummary aggregates all findings in studio DB", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-dash-"));
  try {
    const db = openWebDb(cwd);
    const proj = createProject(db, "portfolio");
    const report: ScanResult = {
      schema_version: 2,
      tool: { name: "yang-pqc", version: "0.0.0" },
      scanned_at: "2026-01-01T00:00:00.000Z",
      duration_ms: 1,
      target: { path: ".", url: null },
      policy_pack: "yyng-default",
      summary: {
        total: 2,
        by_priority: { P1: 0, P2: 1, P3: 0, P4: 0, P5: 1 },
        by_source: { code: 2, dependency: 0, config: 0, cert: 0 },
        shor_broken: 0,
      },
      findings: [
        {
          id: "f1",
          source: "code",
          rule_id: "jwt-hs256",
          algorithm: "HS256",
          location: { path: "a.ts", line: 1 },
          post_quantum_impact: "classical_weak",
          nist_status: "transition",
          policy_violations: [],
          recommended: [],
          priority: "P2",
          severity: "high",
          fingerprint: "a".repeat(96),
          status: "open",
          found: "2026-01-01T00:00:00.000Z",
        },
        {
          id: "f2",
          source: "code",
          rule_id: "inv-ml-kem",
          algorithm: "ML-KEM",
          location: { path: "b.ts", line: 2 },
          post_quantum_impact: "ok",
          nist_status: "allowed",
          policy_violations: [],
          recommended: [],
          priority: "P5",
          severity: "info",
          fingerprint: "b".repeat(96),
          status: "compliant",
          found: "2026-01-01T00:00:00.000Z",
        },
      ],
    };
    importScanResultJson(db, JSON.stringify(report), "ui", { projectId: proj.id });
    const s = portfolioDashboardSummary(db);
    assert.equal(s.project_count, 1);
    assert.equal(s.scanned_project_count, 1);
    assert.equal(s.total_scans, 1);
    assert.equal(s.total_findings, 2);
    assert.equal(s.by_severity.high, 1);
    assert.equal(s.by_severity.info, 1);
    assert.equal(s.risk_findings, 1);
    assert.equal(s.compliant_findings, 1);
    assert.equal(s.by_pqc_label.pqc_ready, 1);
    assert.equal(s.by_pqc_label.unresolved, 1);
    assert.equal(s.by_finding_status.open, 1);
    assert.equal(s.by_finding_status.compliant, 1);
    assert.equal(typeof s.quantum_readiness_score, "number");
    assert.equal(s.projects.length, 1);
    assert.equal(s.projects[0]!.risk_findings, 1);
    assert.equal(s.projects[0]!.by_severity.high, 1);
    assert.equal(s.projects[0]!.by_severity.info, 1);
    assert.equal(s.recent_scans.length, 1);
    assert.deepEqual(s.scans_by_policy, [{ policy_pack: "yyng-default", count: 1 }]);
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("portfolioDashboardSummary dedupes findings by fingerprint per project across scans", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-dash-dedup-"));
  try {
    const db = openWebDb(cwd);
    const proj = createProject(db, "repeat-scan");
    const fpRisk = "c".repeat(96);
    const fpOk = "d".repeat(96);
    const base = {
      schema_version: 2 as const,
      tool: { name: "yang-pqc", version: "0.0.0" },
      duration_ms: 1,
      target: { path: ".", url: null },
      policy_pack: "yyng-default",
    };
    const mkReport = (scanned_at: string, riskPriority: "P2" | "P5"): ScanResult => ({
      ...base,
      scanned_at,
      summary: {
        total: 2,
        by_priority: { P1: 0, P2: riskPriority === "P2" ? 1 : 0, P3: 0, P4: 0, P5: 1 },
        by_source: { code: 2, dependency: 0, config: 0, cert: 0 },
        shor_broken: 0,
      },
      findings: [
        {
          id: "f1",
          source: "code",
          rule_id: "jwt-hs256",
          algorithm: "HS256",
          location: { path: "a.ts", line: 1 },
          post_quantum_impact: "classical_weak",
          nist_status: "transition",
          policy_violations: [],
          recommended: [],
          priority: riskPriority,
          severity: riskPriority === "P2" ? "high" : "info",
          fingerprint: fpRisk,
          status: riskPriority === "P5" ? "compliant" : "open",
          found: scanned_at,
        },
        {
          id: "f2",
          source: "code",
          rule_id: "inv-ml-kem",
          algorithm: "ML-KEM",
          location: { path: "b.ts", line: 2 },
          post_quantum_impact: "ok",
          nist_status: "allowed",
          policy_violations: [],
          recommended: [],
          priority: "P5",
          severity: "info",
          fingerprint: fpOk,
          status: "compliant",
          found: scanned_at,
        },
      ],
    });
    importScanResultJson(db, JSON.stringify(mkReport("2026-01-01T00:00:00.000Z", "P2")), "ui", {
      projectId: proj.id,
    });
    importScanResultJson(db, JSON.stringify(mkReport("2026-01-02T00:00:00.000Z", "P5")), "ui", {
      projectId: proj.id,
    });
    const s = portfolioDashboardSummary(db);
    assert.equal(s.total_scans, 2, "two scan series (not version rows)");
    assert.deepEqual(s.scans_by_policy, [{ policy_pack: "yyng-default", count: 2 }]);
    assert.equal(s.total_findings, 2);
    assert.equal(s.by_priority.P2, 1);
    assert.equal(s.by_priority.P5, 1);
    assert.equal(s.projects[0]!.finding_count, 2);
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("portfolioDashboardSummary counts only latest version per scan series", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-dash-series-"));
  try {
    const db = openWebDb(cwd);
    const proj = createProject(db, "versioned");
    const fpRisk = "e".repeat(96);
    const mk = (scanned_at: string, riskPriority: "P2" | "P5"): ScanResult => ({
      schema_version: 2,
      tool: { name: "yang-pqc", version: "0.0.0" },
      scanned_at,
      duration_ms: 1,
      target: { path: ".", url: null },
      policy_pack: "yyng-default",
      summary: {
        total: 1,
        by_priority: { P1: 0, P2: riskPriority === "P2" ? 1 : 0, P3: 0, P4: 0, P5: riskPriority === "P5" ? 1 : 0 },
        by_source: { code: 1, dependency: 0, config: 0, cert: 0 },
        shor_broken: 0,
      },
      findings: [
        {
          id: "f1",
          source: "code",
          rule_id: "jwt-hs256",
          algorithm: "HS256",
          location: { path: "a.ts", line: 1 },
          post_quantum_impact: "classical_weak",
          nist_status: "transition",
          policy_violations: [],
          recommended: [],
          priority: riskPriority,
          severity: riskPriority === "P2" ? "high" : "info",
          fingerprint: fpRisk,
          status: riskPriority === "P5" ? "compliant" : "open",
          found: scanned_at,
        },
      ],
    });
    const v1 = importScanResultJson(db, JSON.stringify(mk("2026-01-01T00:00:00.000Z", "P2")), "ui", {
      projectId: proj.id,
    });
    importScanResultJson(db, JSON.stringify(mk("2026-02-01T00:00:00.000Z", "P5")), "ui", {
      projectId: proj.id,
      newVersionOfScan: v1.reportId,
    });
    const s = portfolioDashboardSummary(db);
    assert.equal(s.total_scans, 1);
    assert.equal(s.total_findings, 1);
    assert.equal(s.by_priority.P2, 0);
    assert.equal(s.by_priority.P5, 1);
    assert.equal(s.risk_findings, 0);
    assert.equal(s.compliant_findings, 1);
    assert.equal(s.recent_scans.length, 1);
    assert.equal(s.recent_scans[0]!.scan_version, 2);
    assert.deepEqual(s.scans_by_policy, [{ policy_pack: "yyng-default", count: 2 }]);
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});