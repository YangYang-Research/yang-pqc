import { resolve, join } from "node:path";
import { readFileSync } from "node:fs";
import { loadPolicyPack } from "../policy/load.js";
import { packageRoot } from "../paths.js";
import type { CbomFinding, ScanOptions, ScanResult, ScanSummary } from "../types.js";
import { scanWithRipgrep } from "./ripgrep.js";
import { scanDependencies } from "./deps.js";
import { scanConfigFiles } from "./config.js";
import { scanTypeScriptAst } from "./typescript.js";
import { scanKeyMaterial } from "./material.js";
import { ScanContentCache } from "./content-cache.js";
import { resetInternPool } from "./intern.js";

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
  const seenLoc = new Set<string>();
  const out: CbomFinding[] = [];
  for (const f of findings) {
    const locKey = `${f.rule_id}\0${f.location.path}\0${f.location.line ?? 0}`;
    if (seenLoc.has(locKey)) continue;
    if (seen.has(f.fingerprint)) continue;
    seenLoc.add(locKey);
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
    if (f.post_quantum_impact === "shor_broken") shor_broken++;
  }
  return { total: findings.length, by_priority, by_source, shor_broken };
}

export async function runScan(opts: ScanOptions): Promise<ScanResult> {
  resetInternPool();
  const contentCache = new ScanContentCache();
  const root = resolve(opts.root);
  const { packId, rules } = loadPolicyPack(opts.policyPack);
  const findings: CbomFinding[] = [];
  const r = opts.reporter;

  r?.phase("Source code (ripgrep)", root);
  const rg = scanWithRipgrep(root, rules, {});
  findings.push(...rg);
  r?.phaseDone("Source code (ripgrep)", rg.length);

  r?.phase("Config (wrangler, TLS blocks, …)", root);
  const cfg = await scanConfigFiles(root, packId, contentCache);
  findings.push(...cfg);
  r?.phaseDone("Config", cfg.length);

  r?.phase("TypeScript AST", root);
  const ts = scanTypeScriptAst(root, rules);
  findings.push(...ts);
  r?.phaseDone("TypeScript AST", ts.length);

  r?.phase("Key material (PEM, .pub)", root);
  const material = await scanKeyMaterial(root, packId, contentCache);
  findings.push(...material);
  r?.phaseDone("Key material", material.length);

  r?.phase("Dependencies (manifest / lockfile)", root);
  const deps = scanDependencies(root);
  findings.push(...deps);
  r?.phaseDone("Dependencies", deps.length);

  const merged = dedupe(findings).filter(
    (f) => !(f.severity === "info" && f.post_quantum_impact === "ok"),
  );
  if (r && merged.length !== findings.length) {
    r.note(`After dedupe: ${merged.length} findings (raw ${findings.length})`);
  }

  return {
    schema_version: 1,
    tool: { name: "@yangyangxresearch/yang-pqc", version: toolVersion() },
    scanned_at: new Date().toISOString(),
    root,
    policy_pack: packId,
    summary: summarize(merged),
    findings: merged,
  };
}