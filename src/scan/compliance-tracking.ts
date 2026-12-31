import type { CbomFinding } from "../types.js";

function inventoryRuleId(ruleId: string): string {
  return ruleId.startsWith("ast.") ? ruleId.slice(4) : ruleId;
}

/** Compliant / positive inventory rows kept in CBOM for tracking (not remediation queue). */
export function isComplianceTrackingFinding(f: CbomFinding): boolean {
  const ruleId = inventoryRuleId(f.rule_id);
  return (
    f.priority === "P5" ||
    f.severity === "none" ||
    ruleId.startsWith("inv-") ||
    (f.post_quantum_impact === "ok" && f.key_profile?.grade === "pq_ready")
  );
}

/** Normalize compliant hits to P5 + severity info before labeling. */
export function applyComplianceTrackingDefaults(f: CbomFinding): CbomFinding {
  if (!isComplianceTrackingFinding(f)) return f;
  return { ...f, priority: "P5", severity: "info", status: "compliant" };
}