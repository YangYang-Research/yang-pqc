import type {
  CompliancePosture,
  PostQuantumImpact,
  SourceScope,
} from "../types.js";
import type { DedupedPortfolioFinding } from "./portfolio-finding-dedup.js";

export type PortfolioPostQuantumImpactCounts = Record<PostQuantumImpact, number>;
export type PortfolioSourceScopeCounts = Record<SourceScope, number>;
export type PortfolioCompliancePostureCounts = Record<CompliancePosture, number>;

const EMPTY_PQ: PortfolioPostQuantumImpactCounts = {
  shor_broken: 0,
  grover_weakened: 0,
  classical_weak: 0,
  ok: 0,
};

const EMPTY_SCOPE: PortfolioSourceScopeCounts = {
  source: 0,
  test: 0,
  vendored: 0,
  dependency: 0,
};

const EMPTY_POSTURE: PortfolioCompliancePostureCounts = {
  exposed: 0,
  interim: 0,
  cnsa_2_ready: 0,
  pq_native: 0,
  unknown: 0,
};

function normalizePqImpact(raw: string | null | undefined): PostQuantumImpact | null {
  const s = raw?.trim().toLowerCase();
  if (s === "shor_broken" || s === "grover_weakened" || s === "classical_weak" || s === "ok") {
    return s;
  }
  return null;
}

function normalizeScope(raw: string | null | undefined): SourceScope | null {
  const s = raw?.trim().toLowerCase();
  if (s === "source" || s === "test" || s === "vendored" || s === "dependency") return s;
  return null;
}

function normalizePosture(raw: string | null | undefined): CompliancePosture | null {
  const s = raw?.trim().toLowerCase();
  if (
    s === "exposed" ||
    s === "interim" ||
    s === "cnsa_2_ready" ||
    s === "pq_native" ||
    s === "unknown"
  ) {
    return s;
  }
  return null;
}

export function aggregateDedupedByPostQuantumImpact(
  findings: DedupedPortfolioFinding[],
): PortfolioPostQuantumImpactCounts {
  const by = { ...EMPTY_PQ };
  for (const f of findings) {
    const key = normalizePqImpact(f.post_quantum_impact);
    if (key) by[key] += 1;
  }
  return by;
}

export function aggregateDedupedBySourceScope(
  findings: DedupedPortfolioFinding[],
): PortfolioSourceScopeCounts {
  const by = { ...EMPTY_SCOPE };
  for (const f of findings) {
    const key = normalizeScope(f.source_scope);
    if (key) by[key] += 1;
  }
  return by;
}

export function aggregateDedupedByCompliancePosture(
  findings: DedupedPortfolioFinding[],
): PortfolioCompliancePostureCounts {
  const by = { ...EMPTY_POSTURE };
  for (const f of findings) {
    const key = normalizePosture(f.compliance_posture) ?? "unknown";
    by[key] += 1;
  }
  return by;
}