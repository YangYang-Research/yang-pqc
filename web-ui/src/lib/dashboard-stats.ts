export type PortfolioPriorityCounts = {
  P1: number;
  P2: number;
  P3: number;
  P4: number;
  P5: number;
};

export type PortfolioSeverityCounts = {
  critical: number;
  high: number;
  medium: number;
  low: number;
  info: number;
};

export type PortfolioProjectRollup = {
  id: string;
  name: string;
  report_count: number;
  finding_count: number;
  by_priority: PortfolioPriorityCounts;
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
  by_priority: PortfolioPriorityCounts;
  quantum_readiness_score: number | null;
};

export type PortfolioDashboardSummary = {
  project_count: number;
  scanned_project_count: number;
  total_scans: number;
  total_findings: number;
  by_priority: PortfolioPriorityCounts;
  by_severity: PortfolioSeverityCounts;
  quantum_readiness_score: number | null;
  risk_findings: number;
  compliant_findings: number;
  by_pqc_label: {
    vulnerable: number;
    unresolved: number;
    review: number;
    inconclusive: number;
    pqc_ready: number;
  };
  by_finding_status: {
    open: number;
    in_progress: number;
    resolved: number;
    accepted_risk: number;
    false_positive: number;
    compliant: number;
  };
  projects: PortfolioProjectRollup[];
  recent_scans: PortfolioRecentScan[];
  scans_by_policy: PortfolioPolicyScanCount[];
};