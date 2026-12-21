import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import type { PolicyRule } from "../types.js";
import { policyDir } from "../paths.js";

interface PackFile {
  id?: string;
  includes?: string[];
  rules?: PolicyRule[];
}

function readPack(name: string, seen: Set<string>): PolicyRule[] {
  const path = name.endsWith(".yaml") ? join(policyDir(), "packs", name) : join(policyDir(), "packs", `${name}.yaml`);
  if (seen.has(path)) return [];
  seen.add(path);
  const doc = parse(readFileSync(path, "utf8")) as PackFile;
  const out: PolicyRule[] = [];
  for (const inc of doc.includes ?? []) {
    out.push(...readPack(inc, seen));
  }
  for (const rule of doc.rules ?? []) {
    out.push(rule);
  }
  return out;
}

/** Load merged rules; later duplicate ids override earlier. */
export function loadPolicyPack(packId: string): { packId: string; rules: PolicyRule[] } {
  const file = packId.endsWith(".yaml") ? packId : `${packId}.yaml`;
  const raw = readPack(file, new Set());
  const byId = new Map<string, PolicyRule>();
  for (const rule of raw) {
    if (!rule.patterns?.length) continue;
    byId.set(rule.id, {
      ...rule,
      recommend: rule.recommend ?? [],
      policy_violations: rule.policy_violations ?? [],
      allowlist_tags: rule.allowlist_tags,
      severity: rule.severity ?? "warning",
    });
  }
  return { packId, rules: [...byId.values()] };
}

export interface DepCatalogEntry {
  ecosystem: string;
  name: string;
  pqc_posture?: string;
  crypto_role?: string;
  known_algorithms?: string[];
  recommended_upgrade?: string | string[];
  priority?: string;
}

export interface DepCatalog {
  packages: DepCatalogEntry[];
  name_patterns: { pattern: string; crypto_role?: string; pqc_posture?: string; priority?: string }[];
}

export function loadDependencyCatalog(): DepCatalog {
  const path = join(policyDir(), "dependency-catalog.yaml");
  const doc = parse(readFileSync(path, "utf8")) as DepCatalog;
  return {
    packages: doc.packages ?? [],
    name_patterns: doc.name_patterns ?? [],
  };
}