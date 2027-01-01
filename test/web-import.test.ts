import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import type { ScanResult } from "../src/types.js";
import { clearWebProjectsAndScans, openWebDb, resetWebDb, wipeWebProjectsAndScans } from "../src/web/db.js";
import { deleteReportFinding } from "../src/web/finding-delete.js";
import { updateFindingWorkflow, updateFindingWorkflowStatus } from "../src/web/finding-status.js";
import { importScanResultJson, verifyImportScanResultJson } from "../src/web/import-cbom.js";
import { buildReportBaselineFile } from "../src/web/report-baseline.js";
import {
  deleteScanSeriesByReportId,
  deleteSingleReportVersion,
  listProjectScanSeriesHeads,
} from "../src/web/scan-series.js";
import { severityCountsByReportIds } from "../src/web/severity-counts.js";
import { createProject, updateProject } from "../src/web/projects.js";
import { generateApiKey, hashApiKey } from "../src/web/crypto-util.js";

function minimalReport(): ScanResult {
  return {
    schema_version: 2,
    tool: { name: "yang-pqc", version: "0.0.0" },
    scanned_at: "2026-01-01T00:00:00.000Z",
    duration_ms: 1,
    target: { path: ".", url: null },
    policy_pack: "yyng-default",
    summary: {
      total: 0,
      by_priority: { P1: 0, P2: 0, P3: 0, P4: 0, P5: 0 },
      by_source: { code: 0, dependency: 0, config: 0, cert: 0 },
      shor_broken: 0,
    },
    findings: [],
  };
}

test("deleteSingleReportVersion removes one version or whole series", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-del-one-"));
  try {
    const db = openWebDb(cwd);
    const proj = createProject(db, "del-one");
    const v1 = importScanResultJson(db, JSON.stringify(minimalReport()), "ui", {
      projectId: proj.id,
    });
    const later = minimalReport();
    later.scanned_at = "2026-02-01T00:00:00.000Z";
    const v2 = importScanResultJson(db, JSON.stringify(later), "ui", {
      projectId: proj.id,
      newVersionOfScan: v1.reportId,
    });
    assert.throws(() => deleteSingleReportVersion(db, v1.reportId), /root version/i);
    const d2 = deleteSingleReportVersion(db, v2.reportId);
    assert.equal(d2.deletedReports, 1);
    assert.equal(d2.seriesRemoved, false);
    assert.equal(d2.navigateToReportId, v1.reportId);
    const d1 = deleteSingleReportVersion(db, v1.reportId);
    assert.equal(d1.seriesRemoved, true);
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("deleteScanSeriesByReportId removes all versions in series", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-del-series-"));
  try {
    const db = openWebDb(cwd);
    const proj = createProject(db, "del-series");
    const raw1 = JSON.stringify(minimalReport());
    const v1 = importScanResultJson(db, raw1, "ui", { projectId: proj.id });
    const later = minimalReport();
    later.scanned_at = "2026-02-01T00:00:00.000Z";
    const v2 = importScanResultJson(db, JSON.stringify(later), "ui", {
      projectId: proj.id,
      newVersionOfScan: v1.reportId,
    });
    assert.equal(deleteScanSeriesByReportId(db, v1.reportId), 2);
    const count = db.prepare("SELECT COUNT(*) AS c FROM ypqc_cbom_reports").get() as { c: number };
    assert.equal(count.c, 0);
    assert.equal(deleteScanSeriesByReportId(db, v2.reportId), 0);
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("importScanResultJson inserts and deduplicates", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-web-"));
  try {
    const db = openWebDb(cwd);
    const raw = JSON.stringify(minimalReport());
    const proj = createProject(db, "test-project");
    const a = importScanResultJson(db, raw, "ui", {
      displayName: "test-run",
      projectId: proj.id,
    });
    const b = importScanResultJson(db, raw, "api", { projectId: proj.id });
    assert.equal(a.duplicate, false);
    assert.equal(b.duplicate, true);
    assert.equal(a.reportId, b.reportId);
    const count = db.prepare("SELECT COUNT(*) AS c FROM ypqc_cbom_reports").get() as { c: number };
    assert.equal(count.c, 1);
    db.prepare("DELETE FROM ypqc_cbom_reports WHERE id = ?").run(a.reportId);
    const after = db.prepare("SELECT COUNT(*) AS c FROM ypqc_cbom_reports").get() as { c: number };
    assert.equal(after.c, 0);
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("project import starts at v1; new version bumps series", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-ver-"));
  try {
    const db = openWebDb(cwd);
    const proj = createProject(db, "ver-project");
    const raw1 = JSON.stringify(minimalReport());
    const v1 = importScanResultJson(db, raw1, "ui", { projectId: proj.id });
    assert.equal(v1.scanVersion, 1);
    assert.equal(v1.duplicate, false);

    const later = minimalReport();
    later.scanned_at = "2026-02-01T00:00:00.000Z";
    const raw2 = JSON.stringify(later);
    const standalone = importScanResultJson(db, raw2, "ui", { projectId: proj.id });
    assert.equal(standalone.scanVersion, 1);
    assert.notEqual(standalone.scanSeriesId, v1.scanSeriesId);

    const v2 = importScanResultJson(db, raw2, "ui", {
      projectId: proj.id,
      newVersionOfScan: v1.reportId,
    });
    assert.equal(v2.duplicate, false);
    assert.equal(v2.scanVersion, 2);
    assert.equal(v2.scanSeriesId, v1.scanSeriesId);

    const later3 = minimalReport();
    later3.scanned_at = "2026-03-01T00:00:00.000Z";
    const raw3 = JSON.stringify(later3);
    const v3 = importScanResultJson(db, raw3, "ui", {
      projectId: proj.id,
      newVersionOfScan: v2.reportId,
    });
    assert.equal(v3.scanVersion, 3);
    assert.equal(v3.scanSeriesId, v1.scanSeriesId);

    const count = db.prepare("SELECT COUNT(*) AS c FROM ypqc_cbom_reports").get() as { c: number };
    assert.equal(count.c, 4);
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("project list returns one row per scan series with latest version", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-series-list-"));
  try {
    const db = openWebDb(cwd);
    const proj = createProject(db, "series-list");
    const raw1 = JSON.stringify(minimalReport());
    const v1 = importScanResultJson(db, raw1, "ui", {
      projectId: proj.id,
      displayName: "root-scan",
    });
    const later = minimalReport();
    later.scanned_at = "2026-02-01T00:00:00.000Z";
    importScanResultJson(db, JSON.stringify(later), "ui", {
      projectId: proj.id,
      newVersionOfScan: v1.reportId,
    });
    const heads = listProjectScanSeriesHeads(db, proj.id);
    assert.equal(heads.length, 1);
    assert.equal(heads[0]!.version_count, 2);
    assert.equal(heads[0]!.scan_version, 2);
    assert.equal(heads[0]!.display_name, "root-scan");
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("new version rejects scanned_at not after previous version", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-ver-time-"));
  try {
    const db = openWebDb(cwd);
    const proj = createProject(db, "time-check");
    const v1 = importScanResultJson(db, JSON.stringify(minimalReport()), "ui", {
      projectId: proj.id,
    });
    const older = minimalReport();
    older.scanned_at = "2025-12-01T00:00:00.000Z";
    assert.throws(
      () =>
        importScanResultJson(db, JSON.stringify(older), "ui", {
          projectId: proj.id,
          newVersionOfScan: v1.reportId,
        }),
      /scanned time must be after/i,
    );
    const sameTime = minimalReport();
    sameTime.scanned_at = "2026-01-01T00:00:00.000Z";
    assert.throws(
      () =>
        importScanResultJson(db, JSON.stringify(sameTime), "ui", {
          projectId: proj.id,
          newVersionOfScan: v1.reportId,
        }),
      /scanned time must be after/i,
    );
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("new version rejects a different scan target", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-ver-reject-"));
  try {
    const db = openWebDb(cwd);
    const proj = createProject(db, "source-check");
    const v1 = importScanResultJson(db, JSON.stringify(minimalReport()), "ui", {
      projectId: proj.id,
    });
    const wrong = minimalReport();
    wrong.target = { path: "/other-repo", url: null };
    assert.throws(
      () =>
        importScanResultJson(db, JSON.stringify(wrong), "ui", {
          projectId: proj.id,
          newVersionOfScan: v1.reportId,
        }),
      /same scan target/i,
    );
    const count = db.prepare("SELECT COUNT(*) AS c FROM ypqc_cbom_reports").get() as { c: number };
    assert.equal(count.c, 1);
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("createProject and require project on import", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-proj-"));
  try {
    const db = openWebDb(cwd);
    const a = createProject(db, "Alpha");
    const b = createProject(db, "Beta");
    const raw = JSON.stringify(minimalReport());
    const r1 = importScanResultJson(db, raw, "ui", { projectId: a.id });
    const r2 = importScanResultJson(db, raw, "ui", { projectId: b.id });
    assert.equal(r1.duplicate, false);
    assert.equal(r2.duplicate, false);
    assert.notEqual(r1.reportId, r2.reportId);
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("createProject rejects duplicate project names", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-dup-"));
  try {
    const db = openWebDb(cwd);
    createProject(db, "Acme");
    assert.throws(() => createProject(db, "Acme"), /already exists/);
    assert.throws(() => createProject(db, "acme"), /already exists/);
    assert.throws(() => createProject(db, "  Acme  "), /already exists/);
    const b = createProject(db, "Other");
    assert.doesNotThrow(() => updateProject(db, b.id, "Other", "ok"));
    assert.throws(() => updateProject(db, b.id, "Acme"), /already exists/);
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("updateFindingWorkflowStatus patches row", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-status-"));
  try {
    const db = openWebDb(cwd);
    const proj = createProject(db, "status-proj");
    const fp = "aa".repeat(48);
    const report: ScanResult = {
      ...minimalReport(),
      findings: [
        {
          id: `sha384:${fp}`,
          source: "code",
          rule_id: "test-rule",
          location: { path: "src/a.ts", line: 1 },
          post_quantum_impact: "classical_weak",
          nist_status: "allowed",
          policy_violations: [],
          recommended: [],
          priority: "P2",
          severity: "medium",
          fingerprint: fp,
          found: "2026-01-01T00:00:00.000Z",
          status: "open",
        },
      ],
      summary: {
        total: 1,
        by_priority: { P1: 0, P2: 1, P3: 0, P4: 0, P5: 0 },
        by_source: { code: 1, dependency: 0, config: 0, cert: 0 },
        shor_broken: 0,
      },
    };
    const raw = JSON.stringify(report);
    const { reportId } = importScanResultJson(db, raw, "ui", { projectId: proj.id });
    const findingId = (
      db
        .prepare("SELECT finding_id FROM ypqc_cbom_findings WHERE report_id = ? LIMIT 1")
        .get(reportId) as { finding_id: string }
    ).finding_id;
    assert.equal(
      updateFindingWorkflowStatus(db, reportId, findingId, "in_progress"),
      true,
    );
    const row = db
      .prepare("SELECT status FROM ypqc_cbom_findings WHERE report_id = ? AND finding_id = ?")
      .get(reportId, findingId) as { status: string };
    assert.equal(row.status, "in_progress");
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("updateFindingWorkflow persists workflow note and expiration", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-workflow-"));
  try {
    const db = openWebDb(cwd);
    const proj = createProject(db, "wf-proj");
    const fp = "bb".repeat(48);
    const report: ScanResult = {
      ...minimalReport(),
      findings: [
        {
          id: `sha384:${fp}`,
          source: "code",
          rule_id: "test-rule",
          location: { path: "src/a.ts", line: 1 },
          post_quantum_impact: "classical_weak",
          nist_status: "allowed",
          policy_violations: [],
          recommended: [],
          priority: "P2",
          severity: "medium",
          fingerprint: fp,
          found: "2026-01-01T00:00:00.000Z",
          status: "open",
        },
      ],
      summary: {
        total: 1,
        by_priority: { P1: 0, P2: 1, P3: 0, P4: 0, P5: 0 },
        by_source: { code: 1, dependency: 0, config: 0, cert: 0 },
        shor_broken: 0,
      },
    };
    const { reportId } = importScanResultJson(db, JSON.stringify(report), "ui", {
      projectId: proj.id,
    });
    const findingId = (
      db
        .prepare("SELECT finding_id FROM ypqc_cbom_findings WHERE report_id = ? LIMIT 1")
        .get(reportId) as { finding_id: string }
    ).finding_id;
    assert.equal(
      updateFindingWorkflow(db, reportId, findingId, {
        status: "accepted_risk",
        workflow_note: "approved until audit",
        accepted_risk_expires_at: "2026-12-31",
      }),
      true,
    );
    const row = db
      .prepare("SELECT status, detail_json FROM ypqc_cbom_findings WHERE finding_id = ?")
      .get(findingId) as { status: string; detail_json: string };
    assert.equal(row.status, "accepted_risk");
    const detail = JSON.parse(row.detail_json) as {
      workflow: { note: string; accepted_risk_expires_at: string };
    };
    assert.equal(detail.workflow.note, "approved until audit");
    assert.equal(detail.workflow.accepted_risk_expires_at, "2026-12-31");
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("deleteReportFinding removes row and refreshes count", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-del-"));
  try {
    const db = openWebDb(cwd);
    const proj = createProject(db, "del-proj");
    const fp = "cc".repeat(48);
    const report: ScanResult = {
      ...minimalReport(),
      findings: [
        {
          id: `sha384:${fp}`,
          source: "code",
          rule_id: "test-rule",
          location: { path: "src/a.ts", line: 1 },
          post_quantum_impact: "classical_weak",
          nist_status: "allowed",
          policy_violations: [],
          recommended: [],
          priority: "P2",
          severity: "medium",
          fingerprint: fp,
          found: "2026-01-01T00:00:00.000Z",
          status: "open",
        },
      ],
      summary: {
        total: 1,
        by_priority: { P1: 0, P2: 1, P3: 0, P4: 0, P5: 0 },
        by_source: { code: 1, dependency: 0, config: 0, cert: 0 },
        shor_broken: 0,
      },
    };
    const { reportId } = importScanResultJson(db, JSON.stringify(report), "ui", {
      projectId: proj.id,
    });
    const findingId = (
      db
        .prepare("SELECT finding_id FROM ypqc_cbom_findings WHERE report_id = ? LIMIT 1")
        .get(reportId) as { finding_id: string }
    ).finding_id;
    assert.equal(deleteReportFinding(db, reportId, findingId), true);
    const count = (
      db.prepare("SELECT findings_count FROM ypqc_cbom_reports WHERE id = ?").get(reportId) as {
        findings_count: number;
      }
    ).findings_count;
    assert.equal(count, 0);
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("API key hash round-trip", () => {
  const { token, hash } = generateApiKey();
  assert.ok(token.startsWith("ypqc_"));
  assert.equal(hashApiKey(token), hash);
});

test("wipeWebProjectsAndScans clears projects and reports, keeps users and API keys", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-wipe-"));
  try {
    const db = openWebDb(cwd);
    const usersBefore = db.prepare("SELECT COUNT(*) AS c FROM ypqc_local_users").get() as { c: number };
    assert.equal(usersBefore.c, 1);
    const proj = createProject(db, "wipe-me");
    importScanResultJson(db, JSON.stringify(minimalReport()), "ui", { projectId: proj.id });
    const { hash, token } = generateApiKey();
    const keyId = "k1";
    db.prepare(
      "INSERT INTO ypqc_api_keys (id, name, key_prefix, key_hash, project_id) VALUES (?, ?, ?, ?, ?)",
    ).run(keyId, "t", token.slice(0, 12), hash, proj.id);
    wipeWebProjectsAndScans(db);
    assert.equal(
      (db.prepare("SELECT COUNT(*) AS c FROM ypqc_projects").get() as { c: number }).c,
      0,
    );
    assert.equal(
      (db.prepare("SELECT COUNT(*) AS c FROM ypqc_cbom_reports").get() as { c: number }).c,
      0,
    );
    assert.equal(
      (db.prepare("SELECT COUNT(*) AS c FROM ypqc_cbom_findings").get() as { c: number }).c,
      0,
    );
    const keyRow = db.prepare("SELECT project_id FROM ypqc_api_keys WHERE id = ?").get(keyId) as {
      project_id: string | null;
    };
    assert.equal(keyRow.project_id, null);
    assert.equal(
      (db.prepare("SELECT COUNT(*) AS c FROM ypqc_local_users").get() as { c: number }).c,
      1,
    );
    db.close();
    assert.equal(clearWebProjectsAndScans(cwd), true);
    assert.equal(resetWebDb(cwd), true);
    assert.equal(clearWebProjectsAndScans(cwd), false);
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("severityCountsByReportIds groups findings by severity", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-sev-"));
  try {
    const db = openWebDb(cwd);
    const proj = createProject(db, "sev-proj");
    const mkFinding = (severity: string, suffix: string) => {
      const fp = suffix.repeat(48).slice(0, 96);
      return {
        id: `sha384:${fp}`,
        source: "code" as const,
        rule_id: "test-rule",
        location: { path: `src/${suffix}.ts`, line: 1 },
        post_quantum_impact: "classical_weak" as const,
        nist_status: "allowed" as const,
        policy_violations: [],
        recommended: [],
        priority: "P2" as const,
        severity: severity as ScanResult["findings"][0]["severity"],
        fingerprint: fp,
        found: "2026-01-01T00:00:00.000Z",
        status: "open" as const,
      };
    };
    const report: ScanResult = {
      ...minimalReport(),
      findings: [mkFinding("high", "h"), mkFinding("high", "h2"), mkFinding("medium", "m")],
      summary: {
        total: 3,
        by_priority: { P1: 0, P2: 3, P3: 0, P4: 0, P5: 0 },
        by_source: { code: 3, dependency: 0, config: 0, cert: 0 },
        shor_broken: 0,
      },
    };
    const { reportId } = importScanResultJson(db, JSON.stringify(report), "ui", {
      projectId: proj.id,
    });
    const counts = severityCountsByReportIds(db, [reportId]);
    assert.deepEqual(counts.get(reportId), { high: 2, medium: 1 });
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("verifyImportScanResultJson blocks duplicate with open-scan id", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-verify-dup-"));
  try {
    const db = openWebDb(cwd);
    const proj = createProject(db, "verify-dup");
    const imported = importScanResultJson(db, JSON.stringify(minimalReport()), "ui", {
      projectId: proj.id,
    });
    const dup = verifyImportScanResultJson(db, JSON.stringify(minimalReport()), {
      projectId: proj.id,
    });
    assert.equal(dup.canImport, false);
    assert.equal(dup.duplicateReportId, imported.reportId);
    assert.ok(dup.steps.some((s) => s.id === "scan" && s.status === "warn"));
    assert.ok(dup.steps.some((s) => s.id === "outcome"));
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("verifyImportScanResultJson reports policy warn and target fail", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-verify-import-"));
  try {
    const db = openWebDb(cwd);
    const proj = createProject(db, "verify-import");
    const v1 = importScanResultJson(db, JSON.stringify(minimalReport()), "ui", {
      projectId: proj.id,
    });
    const rootId = (
      db
        .prepare(
          `SELECT id FROM ypqc_cbom_reports WHERE scan_series_id = ?
           ORDER BY scan_version ASC LIMIT 1`,
        )
        .get(v1.scanSeriesId) as { id: string }
    ).id;

    const badTarget = minimalReport();
    badTarget.scanned_at = "2026-03-01T00:00:00.000Z";
    badTarget.target = { path: "/other", url: null };
    const failTarget = verifyImportScanResultJson(db, JSON.stringify(badTarget), {
      projectId: proj.id,
      newVersionOfScan: rootId,
    });
    assert.equal(failTarget.canImport, false);
    assert.ok(failTarget.steps.some((s) => s.id === "target" && s.status === "fail"));

    const badPolicy = minimalReport();
    badPolicy.scanned_at = "2026-03-01T00:00:00.000Z";
    badPolicy.policy_pack = "yyng-pqc-compliance";
    const warnPolicy = verifyImportScanResultJson(db, JSON.stringify(badPolicy), {
      projectId: proj.id,
      newVersionOfScan: rootId,
    });
    assert.equal(warnPolicy.canImport, false);
    assert.ok(warnPolicy.steps.some((s) => s.id === "policy" && s.status === "fail"));
    assert.ok(warnPolicy.steps.some((s) => s.id === "outcome" && s.status === "fail"));
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

test("buildReportBaselineFile uses reviewed findings and policy", () => {
  const cwd = mkdtempSync(join(tmpdir(), "ypqc-baseline-export-"));
  try {
    const db = openWebDb(cwd);
    const proj = createProject(db, "base-export");
    const fp = "cc".repeat(48);
    const report: ScanResult = {
      ...minimalReport(),
      findings: [
        {
          id: `sha384:${fp}`,
          source: "code",
          rule_id: "test-rule",
          location: { path: "src/a.ts", line: 1 },
          post_quantum_impact: "classical_weak",
          nist_status: "allowed",
          policy_violations: [],
          recommended: [],
          priority: "P2",
          severity: "medium",
          fingerprint: fp,
          found: "2026-01-01T00:00:00.000Z",
          status: "open",
        },
      ],
      summary: {
        total: 1,
        by_priority: { P1: 0, P2: 1, P3: 0, P4: 0, P5: 0 },
        by_source: { code: 1, dependency: 0, config: 0, cert: 0 },
        shor_broken: 0,
      },
    };
    const { reportId } = importScanResultJson(db, JSON.stringify(report), "ui", {
      projectId: proj.id,
    });
    assert.throws(() => buildReportBaselineFile(db, reportId), /No eligible findings/);
    const findingId = (
      db
        .prepare("SELECT finding_id FROM ypqc_cbom_findings WHERE report_id = ? LIMIT 1")
        .get(reportId) as { finding_id: string }
    ).finding_id;
    updateFindingWorkflowStatus(db, reportId, findingId, "resolved");
    const file = buildReportBaselineFile(db, reportId);
    assert.equal(file.policy, "yyng-default");
    assert.equal(file.slots.length, 1);
    assert.equal(file.slots[0]!.fingerprint, fp);
    assert.equal(file.slots[0]!.status, "resolved");
    db.close();
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});