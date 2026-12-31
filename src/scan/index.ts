import { resolve, join } from "node:path";
import { readFileSync } from "node:fs";
import { loadPolicyPack, loadRulePackOwners } from "../policy/load.js";
import { dedupeFindings, mergeCrossPolicyFindings } from "./merge-findings.js";
import { packageRoot } from "../paths.js";
import type { CbomFinding, ScanOptions, ScanReporter, ScanResult } from "../types.js";
import { scanWithRipgrep } from "./ripgrep.js";
import { scanDependencies } from "./deps.js";
import { scanConfigFiles } from "./config.js";
import { astSupportedCodeCount, scanAst } from "./ast.js";
import { scanKeyMaterial } from "./material.js";
import { scanSecretMaterial } from "./secret-material.js";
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
import { loadYangPqcScanConfig } from "./scan-config.js";
import { enrichFindings, buildScanSummary } from "./enrich-findings.js";
import { findingsFromTlsLogFile } from "./tls-log.js";
import { scanJwksUrls } from "./jwks-probe.js";
import { scanSshUrls } from "./ssh-probe.js";
import { scanSshDaemonConfigs } from "./sshd-config.js";
import { scanInfraServerConfigs } from "./infra/scan.js";
import { findingsFromTlsPqOffers } from "./tls-pq-offer.js";
import { scanLocalSshKeys } from "./local-ssh-keys.js";
import { resolveJwksUrls } from "./remote-urls.js";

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
  const rulePackOwners = loadRulePackOwners();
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

  const pqcConfig = loadYangPqcScanConfig(root);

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

    const sshCfg = await withScanPhase(
      r,
      "ssh-config",
      () => scanSshDaemonConfigs(inventory, rules, store, onPath),
      (hits) => ({ count: hits.length }),
    );
    findings.push(...sshCfg);

    const infraCfg = await withScanPhase(
      r,
      "infra-config",
      () => scanInfraServerConfigs(inventory, rules, store, onPath),
      (hits) => ({ count: hits.length }),
    );
    findings.push(...infraCfg);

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

    const secrets = await withScanPhase(
      r,
      "secret-material",
      async () => scanSecretMaterial(inventory, rules, store, onPath),
      (hits) => ({ count: hits.length }),
    );
    findings.push(...secrets);

    const deps = await withScanPhase(
      r,
      "dependencies",
      () => scanDependencies(inventory, onPath, store),
      (hits) => ({ count: hits.length }),
    );
    findings.push(...deps);
  }

  if (opts.auditLocalKeys) {
    const localKeys = await withScanPhase(
      r,
      "local-ssh-keys",
      async () => scanLocalSshKeys(packId),
      (hits) => ({ count: hits.length }),
    );
    findings.push(...localKeys);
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

    const pqTls = await withScanPhase(
      r,
      "tls-pq-offer",
      () => findingsFromTlsPqOffers(opts.tlsUrls!),
      (hits) => ({ count: hits.length }),
    );
    findings.push(...pqTls);
  }

  if (opts.tlsLogPath) {
    const tlsLog = await withScanPhase(
      r,
      "tls-log",
      async () => findingsFromTlsLogFile(resolve(opts.tlsLogPath!), rules),
      (hits) => ({ count: hits.length, detail: opts.tlsLogPath }),
    );
    findings.push(...tlsLog);
  }

  const jwksTargets = resolveJwksUrls(opts.tlsUrls);
  if (jwksTargets.length) {
    const jwks = await withScanPhase(
      r,
      "jwks",
      () => scanJwksUrls(jwksTargets, rules),
      (hits) => ({ count: hits.length, detail: jwksTargets.join("; ") }),
    );
    findings.push(...jwks);
  }

  if (opts.sshUrls?.length) {
    const ssh = await withScanPhase(
      r,
      "ssh-connecting",
      () => scanSshUrls(opts.sshUrls!, rules),
      (hits) => ({ count: hits.length }),
    );
    await withScanPhase(
      r,
      "ssh-connected",
      async () => ssh,
      (hits) => ({ count: hits.length }),
    );
    findings.push(...ssh);
  }

  const merged = await withScanPhase(
    r,
    "post-process",
    async () => {
      const deduped = dedupeFindings(mergeCrossPolicyFindings(findings, rulePackOwners));
      return enrichFindings(deduped, {
        config: pqcConfig,
        excludeScopes: opts.excludeScopes,
      });
    },
    (finalFindings) => ({
      count: finalFindings.length,
      detail: `raw ${findings.length}`,
    }),
  );

  const target = {
    path: opts.filesystemScan !== false ? root : null,
    url: opts.reportUrl?.trim() ? opts.reportUrl.trim() : null,
  };

  return {
    schema_version: 2,
    tool: { name: "@yangyangxresearch/yang-pqc", version: toolVersion() },
    scanned_at: new Date().toISOString(),
    duration_ms: Date.now() - scanStartedAt,
    target,
    policy_pack: packId,
    summary: buildScanSummary(merged),
    findings: merged,
  };
}