import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import type { ScanResult } from "../src/types.js";
import { clearWebProjectsAndScans, openWebDb, resetWebDb, wipeWebProjectsAndScans } from "../src/web/db.js";
import { deleteReportFinding } from "../src/web/finding-delete.js";
import { updateFindingWorkflow, updateFindingWorkflowStatus } from "../src/web/finding-status.js";
import { importScanResultJson } from "../src/web/import-cbom.js";
import { createProject, updateProject } from "../src/web/projects.js";
import { generateApiKey, hashApiKey } from "../src/web/crypto-util.js";

function minimalReport(): ScanResult {
  return {
    schema_version: 1,
    tool: { name: "yang-pqc", version: "0.0.0" },
    scanned_at: "2026-01-01T00:00:00.000Z",
    duration_ms: 1,
    root: ".",
    policy_pack: "yyng-default",
    summary: {
      total: 0,
      by_priority: { P1: 0, P2: 0, P3: 0 },
      by_source: { code: 0, dependency: 0, config: 0, cert: 0 },
      shor_broken: 0,
    },
    findings: [],
  };
}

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
        by_priority: { P1: 0, P2: 1, P3: 0 },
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
        by_priority: { P1: 0, P2: 1, P3: 0 },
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
        by_priority: { P1: 0, P2: 1, P3: 0 },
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