import type { CbomFinding } from "../types.js";

export const DYNAMIC_ALGORITHM_NOTE = "dynamic_algorithm";

/** AST / dynamic algorithm findings (E15) — excluded from generic TLS inconclusive. */
export function isUnresolvedDynamicFinding(f: CbomFinding): boolean {
  if (f.notes?.includes(DYNAMIC_ALGORITHM_NOTE)) return true;
  if (f.rule_id.startsWith("ast.") && f.rule_id.includes("dynamic")) return true;
  if (f.rule_id === "ast.jvm-crypto-getinstance") return true;
  return false;
}

export type DynamicAstKind = "jvm" | "javascript" | "go" | "python" | "csharp" | "other";

export function dynamicAstKindFromRuleId(ruleId: string): DynamicAstKind {
  if (ruleId.includes("jvm")) return "jvm";
  if (ruleId.includes("javascript") || ruleId.includes("js-crypto")) return "javascript";
  if (ruleId.includes("go-crypto")) return "go";
  if (ruleId.includes("python")) return "python";
  if (ruleId.includes("csharp")) return "csharp";
  return "other";
}

export interface UnresolvedDynamicSummary {
  total: number;
  by_ast: Partial<Record<DynamicAstKind, number>>;
}

export function buildUnresolvedDynamicSummary(findings: CbomFinding[]): UnresolvedDynamicSummary | undefined {
  const by_ast: Partial<Record<DynamicAstKind, number>> = {};
  let total = 0;
  for (const f of findings) {
    if (!isUnresolvedDynamicFinding(f)) continue;
    total++;
    const kind = dynamicAstKindFromRuleId(f.rule_id);
    by_ast[kind] = (by_ast[kind] ?? 0) + 1;
  }
  return total > 0 ? { total, by_ast } : undefined;
}