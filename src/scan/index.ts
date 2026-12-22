import { resolve, join } from "node:path";
import { readFileSync } from "node:fs";
import { loadPolicyPack } from "../policy/load.js";
import { packageRoot } from "../paths.js";
import type { CbomFinding, ScanOptions, ScanReporter, ScanResult, ScanSummary } from "../types.js";
import { scanWithRipgrep } from "./ripgrep.js";
import { scanDependencies } from "./deps.js";
import { scanConfigFiles } from "./config.js";
import { astSupportedCodeCount, scanAst } from "./ast.js";
import { scanKeyMaterial } from "./material.js";
import { ScanContentCache } from "./content-cache.js";
import { ScanFileStore } from "./file-store.js";
import { buildScanInventory } from "./inventory.js";
import { resolveScanMaxDepth } from "./depth.js";
import { resetInternPool } from "./intern.js";
import { bindReporterProgress } from "./progress.js";
import {
  findingsFromTlsProbes,
  probeTlsUrls,
  tlsProbeSummary,
} from "./tls-url.js";
import { materializeGitScanRoot } from "./git-clone.js";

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

function canonicalRuleId(ruleId: string): string {
  return ruleId.startsWith("ast.") ? ruleId.slice(4) : ruleId;
}

function dedupe(findings: CbomFinding[]): CbomFinding[] {
  const seen = new Set<string>();
  const seenLoc = new Set<string>();
  const out: CbomFinding[] = [];
  for (const f of findings) {
    const locKey = `${canonicalRuleId(f.rule_id)}\0${f.location.path}\0${f.location.line ?? 0}`;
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

function scanErrorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

async function withScanPhase<T>(
  reporter: ScanReporter | undefined,
  phaseId: string,
  run: () => Promise<T>,
  done: (result: T) => { count: number; detail?: string },
): Promise<T> {
  reporter?.phase(phaseId);
  try {
    const result = await run();
    const { count, detail } = done(result);
    reporter?.phaseDone(phaseId, count, detail);
    return result;
  } catch (err) {
    reporter?.phaseFail(phaseId, scanErrorMessage(err));
    throw err;
  }
}

export async function runScan(opts: ScanOptions): Promise<ScanResult> {
  const scanStartedAt = Date.now();
  resetInternPool();
  const contentCache = new ScanContentCache();
  const store = new ScanFileStore();
  let root = resolve(opts.root);
  const maxDepth = resolveScanMaxDepth(opts.maxDepth);
  const { packId, rules } = loadPolicyPack(opts.policyPack);
  const findings: CbomFinding[] = [];
  const r = opts.reporter;
  const onPath = bindReporterProgress(r);
  const scanFs = opts.filesystemScan !== false;

  if (scanFs && opts.gitSource) {
    root = resolve(
      await withScanPhase(
        r,
        "git-fetch",
        () => materializeGitScanRoot(opts.gitSource!),
        (checkout) => ({ count: 1, detail: checkout }),
      ),
    );
    r?.setScanRoot?.(root);
  }

  if (scanFs) {
    const inventory = await withScanPhase(
      r,
      "discovery",
      () => buildScanInventory(root, maxDepth, onPath, opts.excludeGlobs ?? []),
      (inv) => ({
        count: inv.files.length,
        detail: `code ${inv.codePaths.length}, config ${inv.configPaths.length}, keys ${inv.keyPaths.length}, dependency ${inv.depManifestPaths.length}, ast ${astSupportedCodeCount(inv.codePaths)}`,
      }),
    );

    const rg = await withScanPhase(
      r,
      "source-code",
      () => scanWithRipgrep(root, rules, inventory.codePaths, { onPath }),
      (hits) => ({ count: hits.length }),
    );
    findings.push(...rg);

    const cfg = await withScanPhase(
      r,
      "config",
      () => scanConfigFiles(inventory, packId, store, contentCache, onPath),
      (hits) => ({ count: hits.length }),
    );
    findings.push(...cfg);

    const rgCodePaths = new Set(rg.map((f) => f.location.path));
    const ast = await withScanPhase(
      r,
      "ast",
      () =>
        scanAst(inventory, rules, store, onPath, { codePathsWithRgHits: rgCodePaths }),
      (hits) => ({ count: hits.length }),
    );
    findings.push(...ast);

    const material = await withScanPhase(
      r,
      "key-material",
      () => scanKeyMaterial(inventory, packId, store, contentCache, onPath),
      (hits) => ({ count: hits.length }),
    );
    findings.push(...material);

    const deps = await withScanPhase(
      r,
      "dependencies",
      () => scanDependencies(inventory, onPath, store),
      (hits) => ({ count: hits.length }),
    );
    findings.push(...deps);
  }

  if (opts.tlsUrls?.length) {
    const probed = await withScanPhase(
      r,
      "tls-connecting",
      () => probeTlsUrls(opts.tlsUrls!),
      (rows) => ({
        count: rows.length,
        detail: rows.map((row) => row.display).join("; "),
      }),
    );
    await withScanPhase(
      r,
      "tls-connected",
      async () => probed,
      (rows) => ({ count: rows.length, detail: tlsProbeSummary(rows) }),
    );
    const tls = await withScanPhase(
      r,
      "tls-endpoint",
      async () => findingsFromTlsProbes(probed, rules),
      (hits) => ({ count: hits.length }),
    );
    findings.push(...tls);
  }

  const merged = await withScanPhase(
    r,
    "post-process",
    async () =>
      dedupe(findings).filter(
        (f) => !(f.severity === "info" && f.post_quantum_impact === "ok"),
      ),
    (finalFindings) => ({
      count: finalFindings.length,
      detail: `raw ${findings.length}`,
    }),
  );

  return {
    schema_version: 1,
    tool: { name: "@yangyangxresearch/yang-pqc", version: toolVersion() },
    scanned_at: new Date().toISOString(),
    duration_ms: Date.now() - scanStartedAt,
    root,
    policy_pack: packId,
    summary: summarize(merged),
    findings: merged,
  };
}