import { resolve, join } from "node:path";
import { readFileSync } from "node:fs";
import { loadPolicyPack } from "../policy/load.js";
import { packageRoot } from "../paths.js";
import type { CbomFinding, ScanOptions, ScanResult, ScanSummary } from "../types.js";
import { scanWithRipgrep } from "./ripgrep.js";
import { scanDependencies } from "./deps.js";
import { scanConfigFiles } from "./config.js";
import { scanTypeScriptAst } from "./typescript.js";
import { scanCertDir } from "./tls.js";

function toolVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(join(packageRoot(), "package.json"), "utf8")) as {
      version?: string;
    };
    return pkg.version ?? "0.0.0";
  } catch {
    return "0.0.0";
  }
}

function dedupe(findings: CbomFinding[]): CbomFinding[] {
  const seen = new Set<string>();
  const out: CbomFinding[] = [];
  for (const f of findings) {
    if (seen.has(f.fingerprint)) continue;
    seen.add(f.fingerprint);
    out.push(f);
  }
  return out.sort((a, b) =>
    a.location.path.localeCompare(b.location.path) || (a.location.line ?? 0) - (b.location.line ?? 0),
  );
}

function summarize(findings: CbomFinding[]): ScanSummary {
  const by_priority = { P1: 0, P2: 0, P3: 0 };
  const by_source = { code: 0, dependency: 0, config: 0, cert: 0 };
  let shor_broken = 0;
  for (const f of findings) {
    by_priority[f.priority]++;
    by_source[f.source]++;
    if (f.quantum_impact === "shor_broken") shor_broken++;
  }
  return { total: findings.length, by_priority, by_source, shor_broken };
}

export function runScan(opts: ScanOptions): ScanResult {
  const root = resolve(opts.root);
  const { packId, rules } = loadPolicyPack(opts.policyPack);
  const findings: CbomFinding[] = [];

  if (!opts.depsOnly) {
    findings.push(
      ...scanWithRipgrep(root, rules, {
        includeLockfiles: opts.includeLockfilesInRipgrep,
        extraExcludes: opts.excludeGlobs,
      }),
    );
    findings.push(...scanConfigFiles(root, packId));
    findings.push(...scanTypeScriptAst(root, rules));
  }

  if (!opts.skipDeps) {
    findings.push(...scanDependencies(root));
  }

  if (opts.certDir) {
    findings.push(...scanCertDir(root, opts.certDir));
  }

  const merged = dedupe(findings).filter(
    (f) => !(f.severity === "info" && f.quantum_impact === "ok"),
  );

  return {
    schema_version: 1,
    tool: { name: "@yangyangxresearch/yang-pqc-scan", version: toolVersion() },
    scanned_at: new Date().toISOString(),
    root,
    policy_pack: packId,
    summary: summarize(merged),
    findings: merged,
  };
}