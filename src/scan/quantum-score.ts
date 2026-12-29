import type { CbomFinding, PqcLabel, SourceScope } from "../types.js";

const LABEL_WEIGHT: Record<PqcLabel, number> = {
  vulnerable: 10,
  unresolved: 5,
  review: 3,
  inconclusive: 2,
  pqc_ready: 0,
};

function productionScope(scope: SourceScope | undefined): boolean {
  return scope !== "test" && scope !== "vendored";
}

/** 0–100 readiness score from labeled production findings. */
export function quantumReadinessScore(findings: readonly CbomFinding[]): number {
  const prod = findings.filter((f) => productionScope(f.source_scope));
  if (prod.length === 0) return 100;
  let penalty = 0;
  for (const f of prod) {
    const label = f.pqc_label ?? "unresolved";
    let w = LABEL_WEIGHT[label];
    if (f.priority === "P1") w *= 1.25;
    penalty += w;
  }
  return Math.max(0, Math.min(100, Math.round(100 - penalty)));
}