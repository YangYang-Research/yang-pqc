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
SELECT project_id, fingerprint, priority, status, rule_id, pqc_label, severity
FROM ranked
WHERE rn = 1
`;

export function listDedupedPortfolioFindings(db: DatabaseSync): DedupedPortfolioFinding[] {
  const rows = db.prepare(DEDUPED_FINDINGS_SQL).all() as {
    project_id: string;
    fingerprint: string;
    priority: string;
    status: string;
    rule_id: string;
    pqc_label: string | null;
    severity: string;
  }[];
  const out: DedupedPortfolioFinding[] = [];
  for (const row of rows) {
    const p = row.priority?.trim().toUpperCase();
    if (!isPriority(p)) continue;
    out.push({
      project_id: row.project_id,
      fingerprint: row.fingerprint,
      priority: p,
      status: row.status ?? "open",
      rule_id: row.rule_id ?? "",
      pqc_label: row.pqc_label,
      severity: row.severity ?? "info",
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