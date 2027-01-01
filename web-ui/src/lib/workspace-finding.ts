import type { WorkspaceFindingRow } from "@/lib/dashboard-stats";
import type { ScanFindingRow } from "@/lib/scan-finding";

export function workspaceFindingRowKey(row: Pick<WorkspaceFindingRow, "report_id" | "finding_id">) {
  return `${row.report_id}:${row.finding_id}`;
}

export function workspaceFindingToScanFinding(row: WorkspaceFindingRow): ScanFindingRow {
  return {
    finding_id: row.finding_id,
    rule_id: row.rule_id,
    severity: row.severity,
    priority: row.priority,
    status: row.status,
    pqc_label: row.pqc_label,
    source: row.source ?? "",
    location_json: row.location_json,
    algorithm: row.algorithm,
    policy_violations_json: row.policy_violations_json ?? "[]",
    recommended_json: row.recommended_json ?? "[]",
    post_quantum_impact: row.post_quantum_impact ?? "ok",
    nist_status: row.nist_status ?? "",
    notes: row.notes,
    role: row.role,
    fingerprint: row.fingerprint,
    detail_json: row.detail_json,
  };
}