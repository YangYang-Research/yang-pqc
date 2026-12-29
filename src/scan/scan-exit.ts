import type { CbomFinding, CompliancePosture, PqcLabel, SourceScope } from "../types.js";

function productionFinding(f: CbomFinding): boolean {
  return f.source_scope !== "test" && f.source_scope !== "vendored";
}

export function scanShouldFail(
  findings: readonly CbomFinding[],
  failOn: PqcLabel[] | undefined,
  failOnPosture?: CompliancePosture[],
): boolean {
  if (!failOn?.length && !failOnPosture?.length) return false;
  const wantLabels = new Set(failOn ?? []);
  const wantPostures = new Set(failOnPosture ?? []);
  return findings.some((f) => {
    if (!productionFinding(f)) return false;
    if (wantPostures.size && f.compliance_posture && wantPostures.has(f.compliance_posture)) {
      return true;
    }
    if (!wantLabels.size) return false;
    const label = f.pqc_label;
    return label ? wantLabels.has(label) : wantLabels.has("unresolved");
  });
}