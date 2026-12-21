import { existsSync } from "node:fs";
import { join, relative } from "node:path";
import { loadDependencyCatalog } from "../policy/load.js";
import type { CbomFinding, PostQuantumImpact, Priority } from "../types.js";
import { findingFingerprint, findingId } from "../fingerprint.js";
import { collectNpmDeps, hasNpmLock } from "./deps/npm.js";
import { collectGoDeps } from "./deps/go.js";

function matchPattern(name: string, pattern: string): boolean {
  const re = new RegExp(
    `^${pattern.replace(/\*/g, ".*").replace(/\?/g, ".")}$`,
    "i",
  );
  return re.test(name);
}

export function scanDependencies(root: string): CbomFinding[] {
  const catalog = loadDependencyCatalog();
  const findings: CbomFinding[] = [];
  const npmDeps = existsSync(join(root, "package.json")) ? collectNpmDeps(root) : [];
  const goDeps = existsSync(join(root, "go.mod")) ? collectGoDeps(root) : [];

  if (existsSync(join(root, "package.json")) && !hasNpmLock(root)) {
    findings.push(missingLockFinding(root));
  }

  for (const dep of npmDeps) {
    findings.push(...depToFindings(root, "npm", dep.name, dep.version, dep.scope, dep.manifest_path, catalog));
  }
  for (const dep of goDeps) {
    findings.push(...depToFindings(root, "go", dep.module, dep.version, dep.scope, dep.manifest_path, catalog));
  }
  return findings;
}

function missingLockFinding(root: string): CbomFinding {
  const rel = "package.json";
  const rule_id = "deps.lock_missing";
  const fp = findingFingerprint({
    rule_id,
    source: "dependency",
    location: { path: rel, line: null },
    package: { ecosystem: "npm", name: "(lock)", version: "0", scope: "direct" },
  });
  return {
    id: findingId(fp),
    source: "dependency",
    rule_id,
    location: { path: rel, line: null },
    post_quantum_impact: "ok",
    nist_status: "allowed",
    policy_violations: [],
    recommended: ["Add package-lock.json, pnpm-lock.yaml, or yarn.lock for transitive CBOM"],
    priority: "P3",
    severity: "medium",
    notes: "lock_missing",
    fingerprint: fp,
  };
}

function depToFindings(
  root: string,
  ecosystem: string,
  name: string,
  version: string,
  scope: "direct" | "transitive",
  manifest_path: string,
  catalog: ReturnType<typeof loadDependencyCatalog>,
): CbomFinding[] {
  const entry = catalog.packages.find((p) => p.ecosystem === ecosystem && p.name === name);
  const pattern = catalog.name_patterns.find((p) => matchPattern(name, p.pattern));
  if (!entry && !pattern) return [];

  const posture = entry?.pqc_posture ?? pattern?.pqc_posture ?? "unknown";
  if (posture === "native_pqc") return [];

  const rule_id = entry ? `dep.catalog.${name}` : `dep.heuristic.${pattern?.pattern}`;
  const relManifest = relative(root, join(root, manifest_path)).replaceAll("\\", "/") || manifest_path;
  const fp = findingFingerprint({
    rule_id,
    source: "dependency",
    location: { path: relManifest, line: null },
    package: { ecosystem, name, version, scope },
  });

  const rec = entry?.recommended_upgrade
    ? Array.isArray(entry.recommended_upgrade)
      ? entry.recommended_upgrade
      : [entry.recommended_upgrade]
    : ["Review vendor PQC roadmap"];

  const quantum: PostQuantumImpact =
    posture === "classical_only" ? "shor_broken" : "classical_weak";
  const priority = (entry?.priority ?? pattern?.priority ?? "P2") as Priority;

  return [
    {
      id: findingId(fp),
      source: "dependency",
      rule_id,
      location: { path: relManifest, line: null },
      post_quantum_impact: quantum,
      nist_status: "transition",
      policy_violations: [],
      recommended: rec,
      priority,
      severity: posture === "classical_only" ? "high" : "low",
      package: { ecosystem, name, version, scope },
      crypto_role: entry?.crypto_role ?? pattern?.crypto_role,
      known_algorithms: entry?.known_algorithms,
      pqc_posture: posture,
      confidence: entry ? "catalog" : "heuristic",
      fingerprint: fp,
    },
  ];
}