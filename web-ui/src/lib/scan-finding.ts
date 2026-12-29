/** Row shape from GET /api/reports/:id findings[]. */
export type ScanFindingRow = {
  finding_id: string;
  rule_id: string;
  severity: string;
  priority: string;
  status: string;
  pqc_label: string | null;
  source: string;
  location_json: string | null;
  algorithm: string | null;
  policy_violations_json: string;
  recommended_json: string;
  post_quantum_impact: string;
  nist_status: string;
  notes: string | null;
  role: string | null;
  fingerprint: string;
  detail_json: string | null;
};