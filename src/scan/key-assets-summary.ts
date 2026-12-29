import type { CbomFinding, KeyAssetSummary } from "../types.js";
import { compliancePostureForFinding } from "./compliance-posture.js";

export function buildKeyAssetsSummary(findings: readonly CbomFinding[]): KeyAssetSummary[] {
  const seen = new Set<string>();
  const out: KeyAssetSummary[] = [];
  for (const f of findings) {
    if (!f.key_profile) continue;
    const key = `${f.fingerprint}\0${f.location.path}\0${f.key_profile.label}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      fingerprint: f.fingerprint,
      path: f.location.path,
      line: f.location.line,
      label: f.key_profile.label,
      grade: f.key_profile.grade,
      compliance_posture: f.compliance_posture ?? compliancePostureForFinding(f),
    });
  }
  return out;
}