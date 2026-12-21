import { relative, resolve } from "node:path";
import { loadPolicyPack } from "../policy/load.js";
import type { CbomFinding, PolicyRule } from "../types.js";
import { findingFingerprint, findingId } from "../fingerprint.js";
import { readFileTextBounded } from "./io.js";
import { walkFilesParallel } from "./walk.js";
import { textMatchesPrefilter, buildPatternIndex } from "./pattern-index.js";
import { hashTextSha384, type ScanContentCache } from "./content-cache.js";
import { internString } from "./intern.js";

const CONFIG_NAMES = new Set([
  "wrangler.toml",
  "docker-compose.yml",
  "docker-compose.yaml",
  "openssl.cnf",
  "Caddyfile",
  "traefik.yml",
  "traefik.yaml",
  "haproxy.cfg",
]);

function acceptConfig(name: string): boolean {
  return (
    CONFIG_NAMES.has(name) ||
    name.endsWith(".nginx") ||
    name.endsWith("nginx.conf") ||
    (name.endsWith(".yaml") && /ingress|gateway|istio/i.test(name))
  );
}

type ConfigHit = Pick<
  CbomFinding,
  "rule_id" | "algorithm" | "role" | "post_quantum_impact" | "nist_status" | "policy_violations" | "recommended" | "priority" | "severity"
> & { line: number; match: string; snippet: string };

function scanTextAgainstRules(text: string, rules: PolicyRule[], prefilterLiterals: string[]): ConfigHit[] {
  if (!textMatchesPrefilter(text, prefilterLiterals)) return [];

  const hits: ConfigHit[] = [];
  for (const rule of rules) {
    if (rule.post_quantum === "ok") continue;
    for (const pattern of rule.patterns) {
      const re = new RegExp(pattern, "gi");
      let m: RegExpExecArray | null;
      while ((m = re.exec(text)) !== null) {
        const line = text.slice(0, m.index).split("\n").length;
        hits.push({
          rule_id: rule.id,
          algorithm: m[0],
          role: rule.category,
          line,
          match: m[0],
          snippet: m[0],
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

export async function scanConfigFiles(
  root: string,
  packId: string,
  cache?: ScanContentCache,
): Promise<CbomFinding[]> {
  const absRoot = resolve(root);
  const { rules } = loadPolicyPack(packId);
  const { prefilterLiterals } = buildPatternIndex(rules);
  const files = await walkFilesParallel(absRoot, ({ name }) => acceptConfig(name), { maxDepth: 6 });
  const batches = await Promise.all(
    files.map(async (file) => {
      const read = readFileTextBounded(file);
      if (!read.ok) return [] as CbomFinding[];
      const rel = internString(relative(absRoot, file).replaceAll("\\", "/"));
      const cacheKey = `cfg:${hashTextSha384(read.text)}`;
      let hits: ConfigHit[] | undefined = cache?.get<ConfigHit[]>(cacheKey);
      if (!hits) {
        hits = scanTextAgainstRules(read.text, rules, prefilterLiterals);
        cache?.set(cacheKey, hits);
      }
      return hits.map((h) => {
        const ruleId = internString(h.rule_id);
        const fp = findingFingerprint({
          rule_id: ruleId,
          source: "config",
          location: { path: rel, line: h.line },
          match: h.match,
        });
        return {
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
        };
      });
    }),
  );

  return batches.flat();
}