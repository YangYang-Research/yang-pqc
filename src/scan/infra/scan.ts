import { relative } from "node:path";
import type { CbomFinding, PolicyRule } from "../../types.js";
import { buildPatternIndex, rulesMatchingLine } from "../pattern-index.js";
import { internString } from "../intern.js";
import { openFinding } from "../../finding.js";
import { findingFingerprint, findingId } from "../../fingerprint.js";
import type { ScanInventory } from "../inventory.js";
import type { ScanFileStore } from "../file-store.js";
import type { ScanPathProgress } from "../progress.js";
import { detectInfraProduct } from "./detect.js";
import { parseInfraFile } from "./parse.js";
import type { InfraDirective } from "./types.js";

function infraPolicyRules(rules: PolicyRule[]): PolicyRule[] {
  return rules.filter(
    (r) =>
      r.category === "tls" ||
      r.category === "ssh" ||
      r.id.startsWith("infra-") ||
      r.id.startsWith("moz-"),
  );
}

function syntheticLine(d: InfraDirective): string {
  if (d.product === "nginx" && d.directive === "ssl_protocols") {
    return `ssl_protocols ${d.value}`;
  }
  if (d.product === "apache" && d.directive === "SSLProtocol") {
    return `SSLProtocol ${d.value}`;
  }
  if (d.product === "java") {
    return `${d.directive} ${d.value}`;
  }
  return `${d.directive} ${d.value}`;
}

function findingFromDirective(d: InfraDirective, rule: PolicyRule): CbomFinding {
  const path = internString(d.relPath);
  const ruleId = internString(rule.id);
  const match = d.value.slice(0, 80);
  const fp = findingFingerprint({
    rule_id: ruleId,
    source: "config",
    location: { path, line: d.line },
    match,
  });
  return openFinding({
    id: findingId(fp),
    source: "config",
    rule_id: ruleId,
    algorithm: internString(match),
    role: internString(d.product),
    location: { path, line: d.line, snippet: d.snippet },
    post_quantum_impact: rule.post_quantum,
    nist_status: rule.nist_status,
    policy_violations: rule.policy_violations ?? [],
    recommended: rule.recommend,
    priority: rule.priority,
    severity: rule.severity,
    notes: `${d.product} ${d.directive}`,
    fingerprint: fp,
  });
}

export async function scanInfraServerConfigs(
  inventory: ScanInventory,
  rules: PolicyRule[],
  store: ScanFileStore,
  onPath?: ScanPathProgress,
): Promise<CbomFinding[]> {
  const absRoot = inventory.scanRoot;
  const infraRules = infraPolicyRules(rules);
  const { entries } = buildPatternIndex(infraRules);
  const candidates = [...new Set([...inventory.configPaths])];
  const seen = new Set<string>();
  const findings: CbomFinding[] = [];

  for (const file of candidates) {
    const rel = relative(absRoot, file).replaceAll("\\", "/");
    const read = store.getText(file);
    if (!read.ok) continue;
    const head = read.text.slice(0, 4000);
    const product = detectInfraProduct(rel, head);
    if (!product) continue;
    onPath?.(rel);
    const directives: InfraDirective[] = parseInfraFile(rel, product, read.text);
    for (const d of directives) {
      const line = syntheticLine(d);
      for (const rule of rulesMatchingLine(line, entries)) {
        const key = `${rel}\0${d.line}\0${rule.id}\0${d.directive}`;
        if (seen.has(key)) continue;
        seen.add(key);
        findings.push(findingFromDirective(d, rule));
      }
      for (const token of d.value.split(/[\s,]+/).filter(Boolean)) {
        const tokenLine = `${d.directive} ${token}`;
        for (const rule of rulesMatchingLine(tokenLine, entries)) {
          const key = `${rel}\0${d.line}\0${rule.id}\0${token}`;
          if (seen.has(key)) continue;
          seen.add(key);
          findings.push(findingFromDirective({ ...d, value: token, snippet: tokenLine }, rule));
        }
      }
    }
  }
  return findings;
}