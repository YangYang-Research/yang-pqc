import type { CbomFinding, PqcLabel } from "../types.js";

import { isUnresolvedDynamicFinding } from "./dynamic-crypto.js";

export function derivePqcLabel(f: CbomFinding): PqcLabel {
  if (isUnresolvedDynamicFinding(f)) {
    return "unresolved";
  }
  if (f.compliance_posture === "pq_native" || f.compliance_posture === "cnsa_2_ready") {
    return "pqc_ready";
  }
  if (f.compliance_posture === "exposed") {
    return "vulnerable";
  }
  if (f.compliance_posture === "interim") {
    return "review";
  }
  if (f.rule_id === "tls-probe-inconclusive" || f.notes?.includes("inconclusive")) {
    return "inconclusive";
  }
  if (f.rule_id.startsWith("inv-") || f.pqc_posture === "post_quantum") {
    return "pqc_ready";
  }
  if (f.rule_id === "tls-hybrid-observed" || f.rule_id === "tls-pq-hybrid-offer-accepted") {
    return "pqc_ready";
  }
  if (f.rule_id.startsWith("tls-pq-probe-inconclusive") || f.rule_id === "tls-pq-probe-inconclusive") {
    return "inconclusive";
  }
  if (f.post_quantum_impact === "shor_broken" && (f.priority === "P1" || f.severity === "critical")) {
    return "vulnerable";
  }
  if (
    f.post_quantum_impact === "shor_broken" ||
    f.nist_status === "disallowed" ||
    f.severity === "high" ||
    f.severity === "critical"
  ) {
    return "vulnerable";
  }
  if (
    f.post_quantum_impact === "grover_weakened" ||
    f.post_quantum_impact === "classical_weak" ||
    f.nist_status === "transition" ||
    f.nist_status === "deprecated"
  ) {
    return "review";
  }
  return "unresolved";
}

export function complianceTierForFinding(f: CbomFinding): string | undefined {
  const v = f.policy_violations[0];
  if (!v) return undefined;
  if (v.startsWith("pp26.")) return v;
  if (v.startsWith("mozilla.")) return "mozilla-intermediate";
  if (v.startsWith("rfc10024.")) return "rfc-10024-hybrid";
  const head = v.split(".")[0];
  return head || v;
}