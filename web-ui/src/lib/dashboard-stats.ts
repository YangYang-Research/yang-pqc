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
  by_post_quantum_impact: Record<
    "shor_broken" | "grover_weakened" | "classical_weak" | "ok",
    number
  >;
  by_source_scope: Record<"source" | "test" | "vendored" | "dependency", number>;
  by_compliance_posture: Record<
    "exposed" | "interim" | "cnsa_2_ready" | "pq_native" | "unknown",
    number
  >;
};

export type WorkspaceFindingRow = {
  finding_id: string;
  report_id: string;
  project_id: string;
  project_name: string;
  report_display_name: string | null;
  scan_version: number;
  fingerprint: string;
  compliance_posture: string | null;
  priority: string;
  severity: string;
  status: string;
  rule_id: string;
  pqc_label: string | null;
  post_quantum_impact: string | null;
  source_scope: string | null;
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