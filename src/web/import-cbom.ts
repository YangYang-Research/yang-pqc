import type { DatabaseSync } from "node:sqlite";
import { parseScanReportJson } from "../baseline.js";
import type { CbomFinding, ScanResult } from "../types.js";
import { sha384Hex, randomId } from "./crypto-util.js";
import { requireProjectId } from "./projects.js";

export type ImportSource = "ui" | "api";

export type ImportScanOptions = {
  displayName?: string;
  projectId?: string | null;
};

function contentFingerprint(report: ScanResult): string {
  const payload = JSON.stringify({
    root: report.root,
    policy_pack: report.policy_pack,
    scanned_at: report.scanned_at,
    findings: report.findings.map((f) => f.fingerprint).sort(),
  });
  return sha384Hex(payload);
}

export function importScanResultJson(
  db: DatabaseSync,
  raw: string,
  source: ImportSource,
  options: ImportScanOptions = {},
): { reportId: string; duplicate: boolean; projectId: string } {
  const report = parseScanReportJson(JSON.parse(raw));
  const projectId = requireProjectId(db, options.projectId);
  const fp = contentFingerprint(report);
  const existing = db
    .prepare(
      "SELECT id FROM ypqc_cbom_reports WHERE project_id = ? AND content_sha384 = ? LIMIT 1",
    )
    .get(projectId, fp) as { id: string } | undefined;
  if (existing) {
    return { reportId: existing.id, duplicate: true, projectId };
  }

  const reportId = randomId();
  const insertReport = db.prepare(`
    INSERT INTO ypqc_cbom_reports (
      id, project_id, display_name, schema_version, scanned_at, duration_ms,
      scan_root, policy_pack, tool_name, tool_version, summary_json, findings_count,
      content_sha384, raw_report_json, import_source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertFinding = db.prepare(`
    INSERT INTO ypqc_cbom_findings (
      id, report_id, finding_id, fingerprint, source, rule_id, algorithm, role,
      location_json, post_quantum_impact, nist_status, policy_violations_json,
      recommended_json, priority, severity, notes, status, pqc_label, compliance_posture, detail_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec("BEGIN");
  try {
    insertReport.run(
      reportId,
      projectId,
      options.displayName ?? report.root,
      report.schema_version,
      report.scanned_at,
      report.duration_ms,
      report.root,
      report.policy_pack,
      report.tool.name,
      report.tool.version,
      JSON.stringify(report.summary),
      report.findings.length,
      fp,
      raw,
      source,
    );
    for (const f of report.findings) {
      insertFinding.run(...findingRow(reportId, f));
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  return { reportId, duplicate: false, projectId };
}

function findingRow(reportId: string, f: CbomFinding): (string | number | null)[] {
  const detail: Record<string, unknown> = {};
  if (f.key_profile) detail.key_profile = f.key_profile;
  if (f.playbook) detail.playbook = f.playbook;
  if (f.source_scope) detail.source_scope = f.source_scope;
  if (f.compliance_tier) detail.compliance_tier = f.compliance_tier;
  return [
    randomId(),
    reportId,
    f.id,
    f.fingerprint,
    f.source,
    f.rule_id,
    f.algorithm ?? null,
    f.role ?? null,
    JSON.stringify(f.location),
    f.post_quantum_impact,
    f.nist_status,
    JSON.stringify(f.policy_violations ?? []),
    JSON.stringify(f.recommended ?? []),
    f.priority,
    f.severity,
    f.notes ?? null,
    f.status ?? "open",
    f.pqc_label ?? null,
    f.compliance_posture ?? null,
    Object.keys(detail).length ? JSON.stringify(detail) : null,
  ];
}
