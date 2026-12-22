import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import type { PolicyRule, PostQuantumImpact } from "../types.js";
import { normalizeSeverity } from "../severity.js";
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
export function listPolicyPackIds(): string[] {
  const dir = join(policyDir(), "packs");
  return readdirSync(dir)
    .filter((f) => f.endsWith(".yaml"))
    .map((f) => f.replace(/\.yaml$/, ""))
    .sort();
}

export const YYNG_DEFAULT_PACK = "yyng-default";

const DEFAULT_BASE_PACK = "yyng-pqc-compliance";

/** Legacy CLI/config id → `yyng-default`. */
export function normalizePolicyPackId(packId: string): string {
  const normalized = packId.replace(/\.yaml$/, "");
  return normalized === "default" ? YYNG_DEFAULT_PACK : normalized;
}

/** Merge order for `yyng-default`: Yang base first, then all other packs A→Z (later wins on duplicate rule id). */
export function defaultMergedPackIds(): string[] {
  const ids = listPolicyPackIds().filter((id) => id !== YYNG_DEFAULT_PACK);
  const rest = ids.filter((id) => id !== DEFAULT_BASE_PACK).sort((a, b) => a.localeCompare(b));
  return ids.includes(DEFAULT_BASE_PACK) ? [DEFAULT_BASE_PACK, ...rest] : rest;
}

export function listPolicyPackIdsForDisplay(): string[] {
  const ids = listPolicyPackIds();
  return [...ids].sort((a, b) => {
    if (a === YYNG_DEFAULT_PACK) return -1;
    if (b === YYNG_DEFAULT_PACK) return 1;
    return a.localeCompare(b);
  });
}

export function loadPackMeta(packId: string): { id: string; includes: string[] } {
  const normalized = normalizePolicyPackId(packId);
  if (normalized === YYNG_DEFAULT_PACK) {
    return {
      id: YYNG_DEFAULT_PACK,
      includes: defaultMergedPackIds().map((id) => `${id}.yaml`),
    };
  }
  const path = join(policyDir(), "packs", `${normalized}.yaml`);
  const doc = parse(readFileSync(path, "utf8")) as PackFile;
  return { id: doc.id ?? normalized, includes: doc.includes ?? [] };
}

export function loadPolicyPack(packId: string): { packId: string; rules: PolicyRule[] } {
  const normalized = normalizePolicyPackId(packId);
  const seen = new Set<string>();
  let raw: PolicyRule[];
  if (normalized === YYNG_DEFAULT_PACK) {
    raw = [];
    for (const id of defaultMergedPackIds()) {
      raw.push(...readPack(`${id}.yaml`, seen));
    }
  } else {
    const file = `${normalized}.yaml`;
    raw = readPack(file, seen);
  }
  const byId = new Map<string, PolicyRule>();
  for (const rawRule of raw) {
    const rule = rawRule as PolicyRule & { quantum?: PostQuantumImpact };
    if (!rule.patterns?.length) continue;
    const post_quantum = rule.post_quantum ?? rule.quantum;
    if (!post_quantum) continue;
    byId.set(rule.id, {
      ...rule,
      post_quantum,
      recommend: rule.recommend ?? [],
      policy_violations: rule.policy_violations ?? [],
      allowlist_tags: rule.allowlist_tags,
      severity: normalizeSeverity(rule.severity, rule.priority),
    });
  }
  return { packId: normalized, rules: [...byId.values()] };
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
