import { canonicalPriorityFromFinding } from "../priority.js";
import { applyComplianceTrackingDefaults } from "./compliance-tracking.js";
import type { CbomFinding, CompliancePosture, PqcLabel, SourceScope } from "../types.js";
import { derivePqcLabel, complianceTierForFinding } from "./pqc-label.js";
import { playbookForRule } from "./playbook.js";
import { scopeForFinding, type YangPqcScanConfig } from "./source-scope.js";
import { quantumReadinessScore } from "./quantum-score.js";
import type { ScanSummary } from "../types.js";
import { compliancePostureForFinding, complianceTierLabel } from "./compliance-posture.js";
import { buildKeyAssetsSummary } from "./key-assets-summary.js";
import { buildUnresolvedDynamicSummary } from "./dynamic-crypto.js";

export interface EnrichFindingsOpts {
  config?: YangPqcScanConfig;
  excludeScopes?: SourceScope[];
}

export function enrichFinding(f: CbomFinding, config?: YangPqcScanConfig): CbomFinding {
  f = applyComplianceTrackingDefaults(f);
  const priority = canonicalPriorityFromFinding(f);
  const source_scope = scopeForFinding(f, config);
  const withPosture = { ...f, source_scope, priority };
  const compliance_posture = compliancePostureForFinding(withPosture);
  const pqc_label = derivePqcLabel({ ...withPosture, compliance_posture });
  const compliance_tier = complianceTierForFinding(withPosture) ?? complianceTierLabel(compliance_posture);
  const playbook = playbookForRule(f.rule_id);
  return {
    ...withPosture,
    source_scope,
    pqc_label,
    compliance_posture,
    compliance_tier,
    ...(playbook ? { playbook } : {}),
  };
}

export function enrichFindings(
  findings: CbomFinding[],
  opts: EnrichFindingsOpts,
): CbomFinding[] {
  const exclude = new Set(opts.excludeScopes ?? []);
  return findings
    .map((f) => enrichFinding(f, opts.config))
    .filter((f) => !exclude.has(f.source_scope ?? "source"));
}

export function buildScanSummary(findings: CbomFinding[]): ScanSummary {
  const by_priority = { P1: 0, P2: 0, P3: 0, P4: 0, P5: 0 };
  const by_source = { code: 0, dependency: 0, config: 0, cert: 0 };
  const by_pqc_label: Partial<Record<PqcLabel, number>> = {};
  const by_source_scope: Partial<Record<SourceScope, number>> = {};
  const by_compliance_posture: Partial<Record<CompliancePosture, number>> = {};
  let shor_broken = 0;
  for (const f of findings) {
    by_priority[f.priority]++;
    by_source[f.source]++;
    if (f.post_quantum_impact === "shor_broken") shor_broken++;
    if (f.pqc_label) by_pqc_label[f.pqc_label] = (by_pqc_label[f.pqc_label] ?? 0) + 1;
    if (f.source_scope) {
      by_source_scope[f.source_scope] = (by_source_scope[f.source_scope] ?? 0) + 1;
    }
    if (f.compliance_posture) {
      by_compliance_posture[f.compliance_posture] =
        (by_compliance_posture[f.compliance_posture] ?? 0) + 1;
    }
  }
  const key_assets = buildKeyAssetsSummary(findings);
  const unresolved_dynamic = buildUnresolvedDynamicSummary(findings);
  return {
    total: findings.length,
    by_priority,
    by_source,
    shor_broken,
    quantum_readiness_score: quantumReadinessScore(findings),
    by_pqc_label,
    by_source_scope,
    by_compliance_posture,
    ...(key_assets.length ? { key_assets } : {}),
    ...(unresolved_dynamic ? { unresolved_dynamic } : {}),
  };
}