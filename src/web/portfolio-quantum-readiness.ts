import { quantumReadinessScore } from "../scan/quantum-score.js";
import type { CbomFinding } from "../types.js";
import type { DedupedPortfolioFinding } from "./portfolio-finding-dedup.js";
import { portfolioPqcLabelFromRow } from "./portfolio-pqc-label.js";

const SCORE_STUB: Omit<CbomFinding, "priority" | "pqc_label" | "fingerprint" | "rule_id"> = {
  id: "portfolio-score-stub",
  source: "code",
  location: { path: "", line: null },
  post_quantum_impact: "ok",
  nist_status: "allowed",
  policy_violations: [],
  recommended: [],
  severity: "info",
  found: "1970-01-01T00:00:00.000Z",
  status: "open",
};

/** Same formula as scan `summary.quantum_readiness_score`, on deduped DB rows. */
export function portfolioQuantumReadinessScore(
  rows: DedupedPortfolioFinding[],
): number | null {
  if (rows.length === 0) return null;
  const findings: CbomFinding[] = rows.map((row) => ({
    ...SCORE_STUB,
    fingerprint: row.fingerprint,
    rule_id: row.rule_id,
    priority: row.priority,
    pqc_label: portfolioPqcLabelFromRow(row),
  }));
  return quantumReadinessScore(findings);
}