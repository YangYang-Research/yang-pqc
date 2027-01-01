import { severityBorderHex } from "@/lib/finding-tone";

export const POST_QUANTUM_IMPACT_ORDER = [
  "shor_broken",
  "grover_weakened",
  "classical_weak",
  "ok",
] as const;

export type PostQuantumImpactKey = (typeof POST_QUANTUM_IMPACT_ORDER)[number];

export const POST_QUANTUM_IMPACT_LABEL: Record<PostQuantumImpactKey, string> = {
  shor_broken: "Shor broken",
  grover_weakened: "Grover weakened",
  classical_weak: "Classical weak",
  ok: "OK",
};

export const POST_QUANTUM_IMPACT_CHART_HEX: Record<PostQuantumImpactKey, string> = {
  shor_broken: severityBorderHex("critical"),
  grover_weakened: severityBorderHex("high"),
  classical_weak: severityBorderHex("medium"),
  ok: severityBorderHex("low"),
};

export const SOURCE_SCOPE_ORDER = ["source", "dependency", "vendored", "test"] as const;
export type SourceScopeKey = (typeof SOURCE_SCOPE_ORDER)[number];

export const SOURCE_SCOPE_LABEL: Record<SourceScopeKey, string> = {
  source: "Source",
  test: "Test",
  vendored: "Vendored",
  dependency: "Dependency",
};

export const SOURCE_SCOPE_CHART_HEX: Record<SourceScopeKey, string> = {
  source: "oklch(0.55 0.18 250)",
  dependency: "oklch(0.62 0.16 155)",
  vendored: "oklch(0.72 0.14 85)",
  test: "oklch(0.65 0.02 260)",
};

export const COMPLIANCE_POSTURE_ORDER = [
  "exposed",
  "interim",
  "cnsa_2_ready",
  "pq_native",
  "unknown",
] as const;

export type CompliancePostureKey = (typeof COMPLIANCE_POSTURE_ORDER)[number];

export const COMPLIANCE_POSTURE_LABEL: Record<CompliancePostureKey, string> = {
  exposed: "Exposed",
  interim: "Interim",
  cnsa_2_ready: "CNSA 2 ready",
  pq_native: "PQ native",
  unknown: "Unknown",
};

export const COMPLIANCE_POSTURE_CHART_HEX: Record<CompliancePostureKey, string> = {
  exposed: severityBorderHex("critical"),
  interim: severityBorderHex("high"),
  cnsa_2_ready: severityBorderHex("medium"),
  pq_native: severityBorderHex("low"),
  unknown: "oklch(0.55 0.12 250)",
};