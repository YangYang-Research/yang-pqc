import type { DatabaseSync } from "node:sqlite";
import type { FindingWorkflowStatus, PqcLabel, Priority } from "../types.js";
import {
  EMPTY_BY_PRIORITY,
  byPriorityFromSummaryJson,
  quantumReadinessScoreFromSummaryJson,
  riskPriorityTotal,
} from "./report-summary.js";
import {
  aggregateDedupedByPriority,
  aggregateDedupedByProject,
  listDedupedPortfolioFindings,
} from "./portfolio-finding-dedup.js";
import { aggregateDedupedByFindingStatus } from "./portfolio-finding-status.js";
import { portfolioQuantumReadinessScore } from "./portfolio-quantum-readiness.js";
import { aggregateDedupedByPqcLabel } from "./portfolio-pqc-label.js";
import {
  aggregateDedupedByCompliancePosture,
  aggregateDedupedByPostQuantumImpact,
  aggregateDedupedBySourceScope,
  type PortfolioCompliancePostureCounts,
  type PortfolioPostQuantumImpactCounts,
  type PortfolioSourceScopeCounts,
} from "./portfolio-dimensions.js";
import {
  EMPTY_PORTFOLIO_SEVERITY,
  type PortfolioSeverityCounts,
  aggregateDedupedBySeverity,
  aggregateDedupedByProjectSeverity,
} from "./portfolio-severity.js";

export type PortfolioProjectRollup = {
  id: string;
  name: string;
  report_count: number;
  finding_count: number;
  by_priority: Record<Priority, number>;
  by_severity: PortfolioSeverityCounts;
  risk_findings: number;
  compliant_findings: number;
  last_scanned_at: string | null;
};

export type PortfolioPolicyScanCount = {
  policy_pack: string;
  count: number;
};

export type PortfolioRecentScan = {
  id: string;
  project_id: string;
  project_name: string;
  display_name: string | null;
  scan_version: number;
  scanned_at: string;
  findings_count: number;
  by_priority: Record<Priority, number>;
  quantum_readiness_score: number | null;
};

export type PortfolioDashboardSummary = {
  project_count: number;
  scanned_project_count: number;
  total_scans: number;
  total_findings: number;
  by_priority: Record<Priority, number>;
  by_severity: PortfolioSeverityCounts;
  quantum_readiness_score: number | null;
  /** P1 + P2 + P3 + P4 across all stored findings. */
  risk_findings: number;
  compliant_findings: number;
  by_pqc_label: Record<PqcLabel, number>;
  by_finding_status: Record<FindingWorkflowStatus, number>;
  projects: PortfolioProjectRollup[];
  recent_scans: PortfolioRecentScan[];
  /** Every stored scan report, grouped by policy_pack at import/run time. */
  scans_by_policy: PortfolioPolicyScanCount[];
  by_post_quantum_impact: PortfolioPostQuantumImpactCounts;
  by_source_scope: PortfolioSourceScopeCounts;
  by_compliance_posture: PortfolioCompliancePostureCounts;
};

export function portfolioDashboardSummary(db: DatabaseSync): PortfolioDashboardSummary {
  const project_count = (
    db.prepare("SELECT COUNT(*) AS c FROM ypqc_projects").get() as { c: number }
  ).c;
  const scanned_project_count = (
    db
      .prepare("SELECT COUNT(DISTINCT project_id) AS c FROM ypqc_cbom_reports")
      .get() as { c: number }
  ).c;
  const total_scans = (
    db
      .prepare("SELECT COUNT(DISTINCT scan_series_id) AS c FROM ypqc_cbom_reports")
      .get() as { c: number }
  ).c;
  const deduped = listDedupedPortfolioFindings(db);
  const total_findings = deduped.length;
  const by_priority = aggregateDedupedByPriority(deduped);
  const by_severity = aggregateDedupedBySeverity(deduped);
  const quantum_readiness_score = portfolioQuantumReadinessScore(deduped);
  const by_pqc_label = aggregateDedupedByPqcLabel(deduped);
  const by_finding_status = aggregateDedupedByFindingStatus(deduped);
  const by_post_quantum_impact = aggregateDedupedByPostQuantumImpact(deduped);
  const by_source_scope = aggregateDedupedBySourceScope(deduped);
  const by_compliance_posture = aggregateDedupedByCompliancePosture(deduped);
  const priorityByProject = aggregateDedupedByProject(deduped);
  const severityByProject = aggregateDedupedByProjectSeverity(deduped);

  const projectRows = db
    .prepare(
      `SELECT p.id, p.name,
              (SELECT COUNT(DISTINCT r.scan_series_id) FROM ypqc_cbom_reports r WHERE r.project_id = p.id) AS report_count,
              0 AS finding_count,
              (SELECT MAX(r.scanned_at) FROM ypqc_cbom_reports r WHERE r.project_id = p.id) AS last_scanned_at
       FROM ypqc_projects p
       ORDER BY p.name COLLATE NOCASE ASC`,
    )
    .all() as {
      id: string;
      name: string;
      report_count: number;
      finding_count: number;
      last_scanned_at: string | null;
    }[];

  const projects: PortfolioProjectRollup[] = projectRows.map((row) => {
    const bp = priorityByProject.get(row.id) ?? { ...EMPTY_BY_PRIORITY };
    const by_severity = severityByProject.get(row.id) ?? { ...EMPTY_PORTFOLIO_SEVERITY };
    const finding_count = Object.values(bp).reduce((a, n) => a + n, 0);
    return {
      id: row.id,
      name: row.name,
      report_count: row.report_count,
      finding_count,
      by_priority: bp,
      by_severity,
      risk_findings: riskPriorityTotal(bp),
      compliant_findings: bp.P5,
      last_scanned_at: row.last_scanned_at,
    };
  });

  const recent_scans: PortfolioRecentScan[] = (
    db
      .prepare(
        `SELECT r.id, r.project_id, p.name AS project_name, r.display_name, r.scan_version, r.scanned_at,
                r.findings_count, r.summary_json
         FROM ypqc_cbom_reports r
         INNER JOIN ypqc_projects p ON p.id = r.project_id
         INNER JOIN (
           SELECT scan_series_id, MAX(scan_version) AS max_ver
           FROM ypqc_cbom_reports
           GROUP BY scan_series_id
         ) lv ON lv.scan_series_id = r.scan_series_id AND r.scan_version = lv.max_ver
         ORDER BY r.created_at DESC`,
      )
      .all() as {
        id: string;
        project_id: string;
        project_name: string;
        display_name: string | null;
        scan_version: number;
        scanned_at: string;
        findings_count: number;
        summary_json: unknown;
      }[]
  ).map((row) => ({
    id: row.id,
    project_id: row.project_id,
    project_name: row.project_name,
    display_name: row.display_name,
    scan_version: row.scan_version,
    scanned_at: row.scanned_at,
    findings_count: row.findings_count,
    by_priority: byPriorityFromSummaryJson(row.summary_json),
    quantum_readiness_score: quantumReadinessScoreFromSummaryJson(row.summary_json),
  }));

  const scans_by_policy = (
    db
      .prepare(
        `SELECT policy_pack, COUNT(*) AS count
         FROM ypqc_cbom_reports
         GROUP BY policy_pack
         ORDER BY count DESC, policy_pack COLLATE NOCASE ASC`,
      )
      .all() as { policy_pack: string; count: number }[]
  ).map((row) => ({
    policy_pack: row.policy_pack,
    count: row.count,
  }));

  return {
    project_count,
    scanned_project_count,
    total_scans,
    total_findings,
    by_priority,
    by_severity,
    quantum_readiness_score,
    risk_findings: riskPriorityTotal(by_priority),
    compliant_findings: by_priority.P5,
    by_pqc_label,
    by_finding_status,
    projects,
    recent_scans,
    scans_by_policy,
    by_post_quantum_impact,
    by_source_scope,
    by_compliance_posture,
  };
}