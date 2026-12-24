import { basename, dirname, join, relative } from "node:path";
import { loadDependencyCatalog } from "../policy/load.js";
import type { CbomFinding, PostQuantumImpact, Priority } from "../types.js";
import { openFinding } from "../finding.js";
import { findingFingerprint, findingId } from "../fingerprint.js";
import { collectNpmDeps, hasNpmLockInWorkspace } from "./deps/npm.js";
import { collectGoDeps } from "./deps/go.js";
import { collectDepsFromManifest } from "./deps/ecosystem.js";
import type { ScanPathProgress } from "./progress.js";
import type { ScanInventory } from "./inventory.js";
import type { ScanFileStore } from "./file-store.js";
import {
  dependencyPolicyViolations,
  findDependencyDeclarationLine,
  formatDependencyAlgorithm,
} from "./deps/locate.js";

function matchPattern(name: string, pattern: string): boolean {
  const re = new RegExp(
    `^${pattern.replace(/\*/g, ".*").replace(/\?/g, ".")}$`,
    "i",
  );
  return re.test(name);
}

export function scanNpmManifestAtFile(
  scanRootAbs: string,
  pkgAbs: string,
  store: ScanFileStore,
  catalog: ReturnType<typeof loadDependencyCatalog>,
): CbomFinding[] {
  const projectDir = dirname(pkgAbs);
  const relPkg = relative(scanRootAbs, pkgAbs).replaceAll("\\", "/");
  const findings: CbomFinding[] = [];
  if (!hasNpmLockInWorkspace(projectDir, scanRootAbs)) {
    findings.push(missingLockFinding(relPkg));
  }
  const npmDeps = collectNpmDeps(projectDir, store);
  for (const dep of npmDeps) {
    findings.push(
      ...depToFindings(
        scanRootAbs,
        projectDir,
        "npm",
        dep.name,
        dep.version,
        dep.scope,
        dep.manifest_path,
        catalog,
        store,
      ),
    );
  }
  return findings;
}

export function scanGoManifestAtFile(
  scanRootAbs: string,
  goAbs: string,
  store: ScanFileStore,
  catalog: ReturnType<typeof loadDependencyCatalog>,
): CbomFinding[] {
  const projectDir = dirname(goAbs);
  const findings: CbomFinding[] = [];
  const goDeps = collectGoDeps(projectDir, store);
  for (const dep of goDeps) {
    findings.push(
      ...depToFindings(
        scanRootAbs,
        projectDir,
        "go",
        dep.module,
        dep.version,
        dep.scope,
        dep.manifest_path,
        catalog,
        store,
      ),
    );
  }
  return findings;
}

export function scanDepManifestAtFile(
  scanRootAbs: string,
  manifestAbs: string,
  store: ScanFileStore | undefined,
  catalog: ReturnType<typeof loadDependencyCatalog>,
): CbomFinding[] {
  const name = basename(manifestAbs);
  if (name === "package.json" && store) {
    return scanNpmManifestAtFile(scanRootAbs, manifestAbs, store, catalog);
  }
  const projectDir = dirname(manifestAbs);
  const rel = relative(scanRootAbs, manifestAbs).replaceAll("\\", "/");
  const findings: CbomFinding[] = [];
  if (name === "package.json" && !hasNpmLockInWorkspace(projectDir, scanRootAbs)) {
    findings.push(missingLockFinding(rel));
  }
  const deps = collectDepsFromManifest(manifestAbs, store);
  for (const dep of deps) {
    findings.push(
      ...depToFindings(
        scanRootAbs,
        projectDir,
        dep.ecosystem,
        dep.name,
        dep.version,
        dep.scope,
        dep.manifest_path,
        catalog,
        store,
      ),
    );
  }
  return findings;
}

export async function scanDependencies(
  inventory: ScanInventory,
  onPath?: ScanPathProgress,
  store?: ScanFileStore,
): Promise<CbomFinding[]> {
  const catalog = loadDependencyCatalog();
  const findings: CbomFinding[] = [];
  const rootAbs = inventory.scanRoot;

  for (const manifestAbs of inventory.depManifestPaths) {
    const rel = relative(rootAbs, manifestAbs).replaceAll("\\", "/");
    onPath?.(rel);
    findings.push(...scanDepManifestAtFile(rootAbs, manifestAbs, store, catalog));
  }

  return findings;
}

function missingLockFinding(relPackageJson: string): CbomFinding {
  const rule_id = "deps.lock_missing";
  const fp = findingFingerprint({
    rule_id,
    source: "dependency",
    location: { path: relPackageJson, line: null },
    package: { ecosystem: "npm", name: "(lock)", version: "0", scope: "direct" },
  });
  return openFinding({
    id: findingId(fp),
    source: "dependency",
    rule_id,
    location: { path: relPackageJson, line: null },
    post_quantum_impact: "ok",
    nist_status: "allowed",
    policy_violations: [],
    recommended: ["Add package-lock.json, pnpm-lock.yaml, or yarn.lock for transitive CBOM"],
    priority: "P3",
    severity: "medium",
    notes: "lock_missing",
    fingerprint: fp,
  });
}

function depToFindings(
  scanRootAbs: string,
  projectDir: string,
  ecosystem: string,
  name: string,
  version: string,
  scope: "direct" | "transitive",
  manifest_path: string,
  catalog: ReturnType<typeof loadDependencyCatalog>,
  store?: ScanFileStore,
): CbomFinding[] {
  const entry = catalog.packages.find((p) => p.ecosystem === ecosystem && p.name === name);
  const pattern = catalog.name_patterns.find((p) => matchPattern(name, p.pattern));
  if (!entry && !pattern) return [];

  const posture = entry?.pqc_posture ?? pattern?.pqc_posture ?? "unknown";
  if (posture === "native_pqc" || posture === "not_crypto") return [];

  const rule_id = entry ? `dep.catalog.${name}` : `dep.heuristic.${pattern?.pattern}`;
  const manifestBasename = basename(manifest_path);
  const relManifest =
    relative(scanRootAbs, join(projectDir, manifest_path)).replaceAll("\\", "/") || manifest_path;

  let line: number | null = null;
  let snippet: string | undefined;
  const manifestAbs = join(projectDir, manifest_path);
  const manifestRead = store?.getText(manifestAbs);
  if (manifestRead?.ok) {
    line = findDependencyDeclarationLine(manifestRead.text, manifestBasename, name);
    if (line != null) {
      snippet = manifestRead.text.split("\n")[line - 1]?.trim().slice(0, 200);
    }
  }

  const cryptoRole = entry?.crypto_role ?? pattern?.crypto_role;
  const knownAlgs = entry?.known_algorithms;
  const algorithm = formatDependencyAlgorithm(cryptoRole, knownAlgs, posture);
  const confidence = entry ? "catalog" : "heuristic";
  const violations = dependencyPolicyViolations(posture, cryptoRole, confidence);

  const fp = findingFingerprint({
    rule_id,
    source: "dependency",
    location: { path: relManifest, line },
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
    openFinding({
      id: findingId(fp),
      source: "dependency",
      rule_id,
      algorithm,
      role: cryptoRole,
      location: { path: relManifest, line, snippet },
      post_quantum_impact: quantum,
      nist_status: "transition",
      policy_violations: violations,
      recommended: rec,
      priority,
      severity: posture === "classical_only" ? "high" : "low",
      package: { ecosystem, name, version, scope },
      crypto_role: cryptoRole,
      known_algorithms: knownAlgs,
      pqc_posture: posture,
      confidence,
      fingerprint: fp,
    }),
  ];
}