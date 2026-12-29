import type { CbomFinding, CompliancePosture } from "../types.js";

/** Map finding + policy tags to compliance posture (C10). */
export function compliancePostureForFinding(f: CbomFinding): CompliancePosture {
  if (f.compliance_posture) return f.compliance_posture;

  if (f.key_profile?.grade === "pq_ready" || f.key_profile?.pq_algorithm) {
    return "pq_native";
  }

  const v0 = f.policy_violations[0] ?? "";
  if (v0.startsWith("pp26.tier_a") || v0.includes("exposed")) {
    return "exposed";
  }
  if (v0.startsWith("pp26.tier_b") || v0.startsWith("rfc10024.hybrid_offer_not")) {
    return "interim";
  }
  if (
    v0.startsWith("rfc10024.hybrid") ||
    f.rule_id === "tls-hybrid-observed" ||
    f.rule_id === "tls-pq-hybrid-offer-accepted"
  ) {
    return "cnsa_2_ready";
  }

  if (f.rule_id.startsWith("inv-") || f.post_quantum_impact === "ok") {
    return f.rule_id.startsWith("inv-") ? "pq_native" : "cnsa_2_ready";
  }

  if (f.key_profile) {
    if (f.key_profile.grade === "critical") return "exposed";
    if (f.key_profile.grade === "weak") return "interim";
    if (f.key_profile.grade === "adequate") return "interim";
  }

  if (f.post_quantum_impact === "shor_broken" && (f.priority === "P1" || f.severity === "critical")) {
    return "exposed";
  }
  if (
    f.post_quantum_impact === "shor_broken" ||
    f.post_quantum_impact === "classical_weak" ||
    f.nist_status === "disallowed"
  ) {
    return "interim";
  }
  if (f.post_quantum_impact === "grover_weakened" || f.nist_status === "transition") {
    return "interim";
  }

  return "unknown";
}

export function complianceTierLabel(posture: CompliancePosture): string {
  switch (posture) {
    case "exposed":
      return "PP-26 EXPOSED";
    case "interim":
      return "PP-26 INTERIM";
    case "cnsa_2_ready":
      return "CNSA-2 / RFC10024 ready";
    case "pq_native":
      return "PQ native";
    default:
      return "unclassified";
  }
}