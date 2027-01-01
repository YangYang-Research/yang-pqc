import type { DatabaseSync } from "node:sqlite";
import type { Priority } from "../types.js";
import { isPriority } from "../priority.js";
import { EMPTY_BY_PRIORITY } from "./report-summary.js";

/** One row per (project_id, fingerprint) from latest report per scan series; worst priority wins across series. */
export type DedupedPortfolioFinding = {
  project_id: string;
  fingerprint: string;
  priority: Priority;
  status: string;
  rule_id: string;
  pqc_label: string | null;
  severity: string;
  post_quantum_impact: string | null;
  compliance_posture: string | null;
  source_scope: string | null;
};

export type WorkspaceFindingRow = DedupedPortfolioFinding & {
  finding_id: string;
  report_id: string;
  project_name: string;
  report_display_name: string | null;
  scan_version: number;
  detail_json: string | null;
  location_json: string | null;
  algorithm: string | null;
  policy_violations_json: string | null;
  recommended_json: string | null;
  source: string;
  nist_status: string;
  notes: string | null;
  role: string | null;
};

const DEDUPED_FINDINGS_SQL = `
WITH latest_reports AS (
  SELECT r.id AS report_id, r.project_id
  FROM ypqc_cbom_reports r
  INNER JOIN (
    SELECT scan_series_id, MAX(scan_version) AS max_ver
    FROM ypqc_cbom_reports
    GROUP BY scan_series_id
  ) lv ON lv.scan_series_id = r.scan_series_id AND r.scan_version = lv.max_ver
),
ranked AS (
  SELECT
    lr.project_id,
    f.fingerprint,
    UPPER(TRIM(f.priority)) AS priority,
    f.status,
    f.rule_id,
    f.pqc_label,
    f.severity,
    f.post_quantum_impact,
    f.compliance_posture,
    f.detail_json,
    ROW_NUMBER() OVER (
      PARTITION BY lr.project_id, f.fingerprint
      ORDER BY
        CASE UPPER(TRIM(f.priority))
          WHEN 'P1' THEN 0 WHEN 'P2' THEN 1 WHEN 'P3' THEN 2 WHEN 'P4' THEN 3 WHEN 'P5' THEN 4
          ELSE 5
        END
    ) AS rn
  FROM ypqc_cbom_findings f
  INNER JOIN latest_reports lr ON lr.report_id = f.report_id
)
SELECT project_id, fingerprint, priority, status, rule_id, pqc_label, severity,
       post_quantum_impact, compliance_posture, detail_json
FROM ranked
WHERE rn = 1
`;

const WORKSPACE_FINDINGS_SQL = `
WITH latest_reports AS (
  SELECT r.id AS report_id, r.project_id, r.display_name, r.scan_version, p.name AS project_name
  FROM ypqc_cbom_reports r
  INNER JOIN ypqc_projects p ON p.id = r.project_id
  INNER JOIN (
    SELECT scan_series_id, MAX(scan_version) AS max_ver
    FROM ypqc_cbom_reports
    GROUP BY scan_series_id
  ) lv ON lv.scan_series_id = r.scan_series_id AND r.scan_version = lv.max_ver
),
ranked AS (
  SELECT
    lr.project_id,
    lr.project_name,
    lr.report_id,
    lr.display_name AS report_display_name,
    lr.scan_version,
    f.finding_id,
    f.fingerprint,
    UPPER(TRIM(f.priority)) AS priority,
    f.status,
    f.rule_id,
    f.pqc_label,
    f.severity,
    f.post_quantum_impact,
    f.compliance_posture,
    f.detail_json,
    f.location_json,
    f.algorithm,
    f.policy_violations_json,
    f.recommended_json,
    f.source,
    f.nist_status,
    f.notes,
    f.role,
    ROW_NUMBER() OVER (
      PARTITION BY lr.project_id, f.fingerprint
      ORDER BY
        CASE UPPER(TRIM(f.priority))
          WHEN 'P1' THEN 0 WHEN 'P2' THEN 1 WHEN 'P3' THEN 2 WHEN 'P4' THEN 3 WHEN 'P5' THEN 4
          ELSE 5
        END
    ) AS rn
  FROM ypqc_cbom_findings f
  INNER JOIN latest_reports lr ON lr.report_id = f.report_id
)
SELECT *
FROM ranked
WHERE rn = 1
`;

function sourceScopeFromDetailJson(raw: string | null | undefined): string | null {
  if (!raw?.trim()) return null;
  try {
    const d = JSON.parse(raw) as { source_scope?: string };
    const s = d.source_scope?.trim().toLowerCase();
    return s || null;
  } catch {
    return null;
  }
}

function mapDedupedRow(row: {
  project_id: string;
  fingerprint: string;
  priority: string;
  status: string;
  rule_id: string;
  pqc_label: string | null;
  severity: string;
  post_quantum_impact: string | null;
  compliance_posture: string | null;
  detail_json: string | null;
}): DedupedPortfolioFinding | null {
  const p = row.priority?.trim().toUpperCase();
  if (!isPriority(p)) return null;
  return {
    project_id: row.project_id,
    fingerprint: row.fingerprint,
    priority: p,
    status: row.status ?? "open",
    rule_id: row.rule_id ?? "",
    pqc_label: row.pqc_label,
    severity: row.severity ?? "info",
    post_quantum_impact: row.post_quantum_impact,
    compliance_posture: row.compliance_posture,
    source_scope: sourceScopeFromDetailJson(row.detail_json),
  };
}

export function listDedupedPortfolioFindings(db: DatabaseSync): DedupedPortfolioFinding[] {
  const rows = db.prepare(DEDUPED_FINDINGS_SQL).all() as Parameters<typeof mapDedupedRow>[0][];
  const out: DedupedPortfolioFinding[] = [];
  for (const row of rows) {
    const mapped = mapDedupedRow(row);
    if (mapped) out.push(mapped);
  }
  return out;
}

export function listWorkspaceFindings(db: DatabaseSync): WorkspaceFindingRow[] {
  const rows = db.prepare(WORKSPACE_FINDINGS_SQL).all() as {
    project_id: string;
    project_name: string;
    report_id: string;
    report_display_name: string | null;
    scan_version: number;
    finding_id: string;
    fingerprint: string;
    priority: string;
    status: string;
    rule_id: string;
    pqc_label: string | null;
    severity: string;
    post_quantum_impact: string | null;
    compliance_posture: string | null;
    detail_json: string | null;
    location_json: string | null;
    algorithm: string | null;
    policy_violations_json: string | null;
    recommended_json: string | null;
    source: string;
    nist_status: string;
    notes: string | null;
    role: string | null;
  }[];
  const out: WorkspaceFindingRow[] = [];
  for (const row of rows) {
    const base = mapDedupedRow(row);
    if (!base) continue;
    out.push({
      ...base,
      finding_id: row.finding_id,
      report_id: row.report_id,
      project_name: row.project_name,
      report_display_name: row.report_display_name,
      scan_version: row.scan_version,
      location_json: row.location_json,
      algorithm: row.algorithm,
      policy_violations_json: row.policy_violations_json,
      recommended_json: row.recommended_json,
      detail_json: row.detail_json,
      source: row.source ?? "",
      nist_status: row.nist_status ?? "",
      notes: row.notes,
      role: row.role,
    });
  }
  return out;
}

export function aggregateDedupedByPriority(
  findings: DedupedPortfolioFinding[],
): Record<Priority, number> {
  const by = { ...EMPTY_BY_PRIORITY };
  for (const f of findings) by[f.priority] += 1;
  return by;
}

export function aggregateDedupedByProject(
  findings: DedupedPortfolioFinding[],
): Map<string, Record<Priority, number>> {
  const map = new Map<string, Record<Priority, number>>();
  for (const f of findings) {
    let by = map.get(f.project_id);
    if (!by) {
      by = { ...EMPTY_BY_PRIORITY };
      map.set(f.project_id, by);
    }
    by[f.priority] += 1;
  }
  return map;
}