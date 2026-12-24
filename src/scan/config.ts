import { relative } from "node:path";
import { loadPolicyPack } from "../policy/load.js";
import type { CbomFinding, PolicyRule } from "../types.js";
import { openFinding } from "../finding.js";
import { findingFingerprint, findingId } from "../fingerprint.js";
import type { ScanInventory } from "./inventory.js";
import type { ScanFileStore } from "./file-store.js";
import { textMatchesPrefilter, buildPatternIndex } from "./pattern-index.js";
import { hashTextSha384, type ScanContentCache } from "./content-cache.js";
import { internString } from "./intern.js";
import type { ScanPathProgress } from "./progress.js";
import { isAllowlistedMatch } from "./allowlist-context.js";
import { isDedicatedSecretRule } from "./secret-material.js";

export { isConfigFileName } from "./routes.js";

type ConfigHit = Pick<
  CbomFinding,
  "rule_id" | "algorithm" | "role" | "post_quantum_impact" | "nist_status" | "policy_violations" | "recommended" | "priority" | "severity"
> & { line: number; match: string; snippet: string; lineText: string };

function scanTextAgainstRules(text: string, rules: PolicyRule[], prefilterLiterals: string[]): ConfigHit[] {
  if (!textMatchesPrefilter(text, prefilterLiterals)) return [];

  const hits: ConfigHit[] = [];
  for (const rule of rules) {
    if (rule.post_quantum === "ok") continue;
    if (isDedicatedSecretRule(rule.id)) continue;
    for (const pattern of rule.patterns) {
      const re = new RegExp(pattern, "gi");
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) {
        const matchIndex = text[m.index] === "\n" ? m.index + 1 : m.index;
        const line = text.slice(0, matchIndex).split("\n").length;
        const lineStart = text.lastIndexOf("\n", matchIndex) + 1;
        const lineEnd = text.indexOf("\n", matchIndex);
        const lineText = text.slice(lineStart, lineEnd === -1 ? undefined : lineEnd);
        hits.push({
          rule_id: rule.id,
          algorithm: m[0],
          role: rule.category,
          line,
          match: m[0],
          snippet: lineText.trim().slice(0, 200),
          lineText,
          post_quantum_impact: rule.post_quantum,
          nist_status: rule.nist_status,
          policy_violations: rule.policy_violations ?? [],
          recommended: rule.recommend,
          priority: rule.priority,
          severity: rule.severity,
        });
      }
    }
  }
  return hits;
}

export function scanConfigAtFile(
  absRoot: string,
  file: string,
  rules: PolicyRule[],
  prefilterLiterals: string[],
  store: ScanFileStore,
  cache?: ScanContentCache,
): CbomFinding[] {
  const rel = internString(relative(absRoot, file).replaceAll("\\", "/"));
  const read = store.getText(file);
  if (!read.ok) return [];
  const cacheKey = `cfg:${hashTextSha384(read.text)}`;
  let hits: ConfigHit[] | undefined = cache?.get<ConfigHit[]>(cacheKey);
  if (!hits) {
    hits = scanTextAgainstRules(read.text, rules, prefilterLiterals);
    cache?.set(cacheKey, hits);
  }
  const rulesById = new Map(rules.map((r) => [r.id, r]));
  return hits.flatMap((h) => {
    const rule = rulesById.get(h.rule_id);
    if (rule && isAllowlistedMatch(rule, { path: rel, line: h.lineText, snippet: h.snippet })) {
      return [];
    }
    const ruleId = internString(h.rule_id);
    const fp = findingFingerprint({
      rule_id: ruleId,
      source: "config",
      location: { path: rel, line: h.line },
      match: h.match,
    });
    return openFinding({
      id: findingId(fp),
      source: "config" as const,
      rule_id: ruleId,
      algorithm: internString(h.algorithm ?? h.match),
      role: internString(h.role ?? "config"),
      location: { path: rel, line: h.line, snippet: h.snippet },
      post_quantum_impact: h.post_quantum_impact,
      nist_status: h.nist_status,
      policy_violations: h.policy_violations,
      recommended: h.recommended,
      priority: h.priority,
      severity: h.severity,
      fingerprint: fp,
    });
  });
}

export async function scanConfigFiles(
  inventory: ScanInventory,
  packId: string,
  store: ScanFileStore,
  cache?: ScanContentCache,
  onPath?: ScanPathProgress,
): Promise<CbomFinding[]> {
  const absRoot = inventory.scanRoot;
  const { rules } = loadPolicyPack(packId);
  const { prefilterLiterals } = buildPatternIndex(rules);
  const batches = await Promise.all(
    inventory.configPaths.map(async (file) => {
      onPath?.(relative(absRoot, file).replaceAll("\\", "/"));
      return scanConfigAtFile(absRoot, file, rules, prefilterLiterals, store, cache);
    }),
  );

  return batches.flat();
}