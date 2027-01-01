#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { runScan } from "./scan/index.js";
import { parseGitScanSource } from "./scan/git-clone.js";
import { parseScanMaxDepth } from "./scan/depth.js";
import {
  evaluateFindingsAgainstBaseline,
  findingsEligibleForBaseline,
  readBaseline,
  readScanReport,
  writeBaseline,
} from "./baseline.js";
import { diffScanResults } from "./diff.js";
import { currentVersion, runUpdate } from "./cli/update.js";
import {
  BASELINE_VERIFY_PHASE,
  buildDiscoverySteps,
  buildScanSteps,
  createScanReporter,
  printScanBanner,
  printScanSummary,
  printScanResultFailed,
  printScanResultHeading,
  printVerifyResult,
} from "./cli/scan-ui.js";
import { getDefaultPolicyPack } from "./cli/policy-config.js";
import {
  policyUsage,
  runPolicyList,
  runPolicySetDefault,
  runPolicySetPolicyInteractive,
  runPolicyShow,
  runPolicyUpdate,
} from "./cli/policy-cmd.js";
import { scanUsage } from "./cli/scan-cmd.js";
import { baselineUsage } from "./cli/baseline-cmd.js";
import { verifyUsage } from "./cli/verify-cmd.js";
import { appendCliFlag, collectExcludeGlobs, type CliFlagValue } from "./cli/exclude-flags.js";
import { collectScanUrls } from "./cli/url-flags.js";
import { isWebHttpsUrl, resolveSshUrls, tlsUrlsOnly } from "./scan/remote-urls.js";
import {
  collectRepeatableFlag,
  parseExcludeScopes,
  parseFailOnGates,
  flagBool,
} from "./cli/scan-flags.js";
import { scanShouldFail } from "./scan/scan-exit.js";
import {
  bannerWorkspaceFolder,
  ensureYangPqcWorkspace,
  formatBannerWorkspaceRelativePath,
  GIT_SCAN_BANNER_PATH,
  ypqcAutoBaselinePathFromReport,
  ypqcAutoReportPath,
  ypqcAutoVerifyReportPath,
} from "./cli/auto-report.js";
import { buildVerifyResult, renderVerifyJson } from "./report/verify-json.js";
import { printCliBanner } from "./cli/banner.js";
import { rootUsage } from "./cli/root-usage.js";
import { parseWebPort, webUsage } from "./cli/web-cmd.js";
import { clearWebProjectsAndScans, resetWebDb } from "./web/db.js";
import { startWebServer } from "./web/server.js";
import { startWebDebugUi } from "./web/web-ui-debug.js";
import {
  assertOutputExtension,
  parseScanFormat,
  renderScanOutput,
} from "./cli/scan-output.js";
import {
  buildScanTargetPlans,
  outputPathForScanTarget,
  type ScanTargetPlan,
} from "./cli/scan-target-plans.js";
import type { ScanResult } from "./types.js";

function parseArgs(argv: string[]): {
  cmd: string;
  positional: string[];
  flags: Map<string, CliFlagValue>;
} {
  const flags = new Map<string, CliFlagValue>();
  const positional: string[] = [];
  let cmd = "";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--") continue;
    if (a === "-h" || a === "--help" || a === "-?") {
      flags.set("help", true);
      continue;
    }
    if (a.startsWith("--")) {
      const body = a.slice(2);
      const eq = body.indexOf("=");
      if (eq > 0) {
        appendCliFlag(flags, body.slice(0, eq), body.slice(eq + 1));
        continue;
      }
      const key = body;
      const next = argv[i + 1];
      if (next && !next.startsWith("-")) {
        if (
          key === "exclude" ||
          key === "url" ||
          key === "exclude-scope" ||
          key === "fail-on"
        ) {
          appendCliFlag(flags, key, next);
        }
        else flags.set(key, next);
        i++;
      } else {
        flags.set(key, true);
      }
    } else if (a.startsWith("-") && a.length === 2) {
      const key = a.slice(1);
      const next = argv[i + 1];
      if (key === "o" && next) {
        flags.set("output", next);
        i++;
      } else if (key === "p" && next) {
        flags.set("path", next);
        i++;
      } else if (key === "f" && next) {
        flags.set("format", next);
        i++;
      } else if (key === "e" && next) {
        appendCliFlag(flags, "exclude", next);
        i++;
      } else if (key === "u" && next) {
        appendCliFlag(flags, "url", next);
        i++;
      } else if (key === "g" && next) {
        flags.set("git", next);
        i++;
      } else if (key === "i" && next) {
        flags.set("input", next);
        i++;
      } else if (key === "b" && next) {
        flags.set("baseline", next);
        i++;
      } else if (key === "h") {
        flags.set("help", true);
      }
    } else if (!cmd) {
      cmd = a;
    } else {
      positional.push(a);
    }
  }
  return { cmd, positional, flags };
}

function flagStr(flags: Map<string, CliFlagValue>, name: string): string | undefined {
  const v = flags.get(name);
  return typeof v === "string" ? v : undefined;
}

function wantsHelp(argv: string[]): boolean {
  return argv.includes("-h") || argv.includes("--help");
}

function resolvePolicyPack(flags: Map<string, CliFlagValue>): string {
  return flagStr(flags, "policy") ?? getDefaultPolicyPack();
}

function resolveScanMaxDepthFlag(flags: Map<string, CliFlagValue>): number | undefined {
  try {
    return parseScanMaxDepth(flagStr(flags, "max-depth"));
  } catch {
    return undefined;
  }
}

function hasStandaloneProbes(
  urlInputs: string[],
  probes: {
    sshUrls?: string[];
    tlsLogPath?: string;
    auditLocalKeys?: boolean;
  },
): boolean {
  return (
    urlInputs.length > 0 ||
    Boolean(probes.sshUrls?.length) ||
    Boolean(probes.tlsLogPath) ||
    Boolean(probes.auditLocalKeys)
  );
}

function scanStepsForPlan(plan: ScanTargetPlan) {
  const urlInputs = [...(plan.tlsUrls ?? []), ...(plan.sshUrls ?? [])];
  return buildScanSteps({
    filesystem: plan.filesystemScan,
    auditLocalKeys: Boolean(plan.auditLocalKeys),
    tls: Boolean(plan.tlsUrls?.length),
    tlsLog: Boolean(plan.tlsLogPath),
    jwks: (plan.tlsUrls ?? []).some((u) => isWebHttpsUrl(u)),
  });
}

function discoveryStepsForPlan(plan: ScanTargetPlan) {
  return buildDiscoverySteps({
    git: Boolean(plan.gitSource),
    walk: plan.filesystemScan,
    tls: Boolean(plan.tlsUrls?.length),
    ssh: Boolean(plan.sshUrls?.length),
  });
}

function scanBannerForPlan(plan: ScanTargetPlan, common: { version: string; policy: string }) {
  const probeOnly = !plan.filesystemScan;
  const repo = plan.gitSource ? parseGitScanSource(plan.gitSource).display : undefined;
  return {
    version: common.version,
    workingFolder: bannerWorkspaceFolder(),
    ...(probeOnly
      ? { url: plan.reportUrl ?? "remote probes" }
      : { root: plan.gitSource ? GIT_SCAN_BANNER_PATH : plan.root }),
    policy: common.policy,
    repo,
  };
}

function probeScanOptions(flags: Map<string, CliFlagValue>) {
  const urlInputs = collectScanUrls(flags);
  const tlsUrls = tlsUrlsOnly(urlInputs);
  const sshUrls = resolveSshUrls(urlInputs);
  const tlsLog = flagStr(flags, "tls-log");
  const gates = parseFailOnGates(flags);
  return {
    tlsUrls: tlsUrls.length ? tlsUrls : undefined,
    sshUrls: sshUrls.length ? sshUrls : undefined,
    tlsLogPath: tlsLog,
    excludeScopes: parseExcludeScopes(flags),
    failOn: gates.labels,
    failOnPosture: gates.postures,
    auditLocalKeys: flagBool(flags, "audit-local-keys"),
  };
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.length === 0) {
    rootUsage();
    return;
  }

  const { cmd, positional, flags } = parseArgs(argv);

  if (wantsHelp(argv) || flags.get("help") === true) {
    if (cmd === "policy") {
      policyUsage();
      return;
    }
    if (cmd === "scan") {
      scanUsage();
      return;
    }
    if (cmd === "baseline") {
      baselineUsage();
      return;
    }
    if (cmd === "snapshot") {
      console.error(
        "The snapshot command was renamed to baseline. Use: yang-pqc baseline -i <report.json> -o <baseline.json>",
      );
      baselineUsage();
      return;
    }
    if (cmd === "verify") {
      verifyUsage();
      return;
    }
    if (cmd === "web") {
      webUsage();
      return;
    }
    rootUsage();
    return;
  }

  if (cmd === "version" || flags.get("version") === true) {
    printCliBanner("root");
    console.log(currentVersion());
    return;
  }

  if (cmd === "policy") {
    if (positional.length > 0) {
      policyUsage();
      process.exitCode = 1;
      return;
    }
    const json = flags.get("json") === true;
    const list = flags.get("list") === true;
    const show = flagStr(flags, "show");
    const wantsSetPolicy = flags.has("set-policy");
    const setPolicy = flagStr(flags, "set-policy");
    const updatePolicy = flags.get("update") === true;
    const actions = [list, !!show, wantsSetPolicy, updatePolicy].filter(Boolean).length;
    if (actions > 1) {
      policyUsage();
      process.exitCode = 1;
      return;
    }
    if (updatePolicy) {
      await runPolicyUpdate(json);
      return;
    }
    if (wantsSetPolicy) {
      if (setPolicy) {
        runPolicySetDefault(setPolicy, json);
      } else {
        await runPolicySetPolicyInteractive(json);
      }
      return;
    }
    if (list) {
      runPolicyList(json);
      return;
    }
    if (show) {
      runPolicyShow(show, json);
      return;
    }
    policyUsage();
    return;
  }

  if (cmd === "update") {
    process.exitCode = runUpdate(flagStr(flags, "tag") ?? "latest", flags.get("yes") === true);
    return;
  }

  if (cmd === "diff") {
    const [oldP, newP] = positional;
    if (!oldP || !newP) throw new Error("Usage: diff <old.json> <new.json>");
    const oldR = JSON.parse(readFileSync(resolve(oldP), "utf8")) as ScanResult;
    const newR = JSON.parse(readFileSync(resolve(newP), "utf8")) as ScanResult;
    const d = diffScanResults(oldR, newR);
    printCliBanner("root", "stderr");
    console.log(JSON.stringify(d, null, 2));
    return;
  }

  if (cmd === "snapshot") {
    console.error(
      "The snapshot command was renamed to baseline. Use: yang-pqc baseline -i <report.json> -o <baseline.json>",
    );
    baselineUsage();
    process.exitCode = 1;
    return;
  }

  if (cmd === "baseline") {
    if (positional.length > 0) {
      baselineUsage();
      process.exitCode = 1;
      return;
    }
    const reportPath = flagStr(flags, "input") ?? flagStr(flags, "report");
    const outExplicit = flagStr(flags, "o") ?? flagStr(flags, "output");
    if (!reportPath) {
      baselineUsage();
      if (outExplicit) process.exitCode = 1;
      return;
    }
    printCliBanner("baseline");
    try {
      const reportResolved = resolve(reportPath);
      ensureYangPqcWorkspace();
      const outResolved = outExplicit
        ? resolve(outExplicit)
        : ypqcAutoBaselinePathFromReport(reportResolved);
      const report = readScanReport(reportResolved);
      const eligible = findingsEligibleForBaseline(report.findings);
      const skipped = report.findings.length - eligible.length;
      if (eligible.length === 0) {
        throw new Error(
          "No eligible findings in this CBOM report. Set finding `status` in the CBOM before building a baseline — " +
            "include at least one of: resolved, accepted_risk, false_positive, compliant " +
            "(open and in_progress are not included). " +
            "Or upload the CBOM in Yang Studio to review findings and publish a baseline quickly.",
        );
      }
      writeBaseline(outResolved, report.policy_pack, eligible);
      const skipNote =
        skipped > 0
          ? ` (${skipped} skipped — only resolved, accepted risk, false positive, compliant)`
          : "";
      console.log(
        `Wrote baseline with ${eligible.length} findings (policy ${report.policy_pack})${skipNote} to ${outResolved}`,
      );
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
    return;
  }

  if (cmd === "verify") {
    if (positional.length > 0) {
      verifyUsage();
      process.exitCode = 1;
      return;
    }
    const scanPath = flagStr(flags, "path");
    const gitSource = flagStr(flags, "git");
    const tlsUrls = collectScanUrls(flags);
    const baselineFile = flagStr(flags, "baseline");
    if (scanPath && gitSource) {
      console.error("Use either --path/-p or --git/-g, not both.");
      process.exitCode = 1;
      return;
    }
    if (!baselineFile) {
      verifyUsage();
      if (scanPath || gitSource || tlsUrls.length > 0) process.exitCode = 1;
      return;
    }
    const verifyProbes = probeScanOptions(flags);
    const verifyHasProbes = hasStandaloneProbes(tlsUrls, verifyProbes);
    if (!scanPath && !verifyHasProbes && !gitSource) {
      verifyUsage();
      return;
    }
    const maxDepth = resolveScanMaxDepthFlag(flags);
    if (maxDepth === undefined) {
      verifyUsage();
      process.exitCode = 1;
      return;
    }
    const baselineResolved = resolve(baselineFile);
    const baseline = readBaseline(baselineResolved);
    const excludeGlobs = collectExcludeGlobs(flags);
    const targetPlans = buildScanTargetPlans({
      scanPath,
      gitSource,
      urlInputs: tlsUrls,
      tlsLogPath: verifyProbes.tlsLogPath,
      auditLocalKeys: verifyProbes.auditLocalKeys,
    });
    if (gitSource) ensureYangPqcWorkspace();

    const verifyOutExplicit = flagStr(flags, "output") ?? flagStr(flags, "o");
    let verifyFailed = false;

    for (const plan of targetPlans) {
      printScanBanner({
        ...scanBannerForPlan(plan, { version: currentVersion(), policy: baseline.policy }),
        baseline: formatBannerWorkspaceRelativePath(baselineResolved),
      });

      const reporter = createScanReporter({
        scanRoot: plan.root,
        discoverySteps: discoveryStepsForPlan(plan),
        scanSteps: scanStepsForPlan(plan),
      });

      let result: ScanResult;
      try {
        result = await runScan({
          root: plan.root,
          policyPack: baseline.policy,
          maxDepth,
          excludeGlobs,
          filesystemScan: plan.filesystemScan,
          reportUrl: plan.reportUrl,
          gitSource: plan.gitSource,
          reporter,
          tlsUrls: plan.tlsUrls,
          sshUrls: plan.sshUrls,
          tlsLogPath: plan.tlsLogPath,
          auditLocalKeys: plan.auditLocalKeys,
          excludeScopes: verifyProbes.excludeScopes,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        printScanResultFailed(message);
        process.exitCode = 1;
        return;
      }

      reporter.phase(BASELINE_VERIFY_PHASE);
      const { annotations, added } = evaluateFindingsAgainstBaseline(
        result.findings,
        baseline.slots,
      );
      if (added.length > 0) {
        verifyFailed = true;
        reporter.phaseFail(
          BASELINE_VERIFY_PHASE,
          `${added.length} new finding${added.length === 1 ? "" : "s"}`,
        );
      } else {
        reporter.phaseDone(
          BASELINE_VERIFY_PHASE,
          result.findings.length,
          "match baseline",
        );
      }

      try {
        ensureYangPqcWorkspace();
        const savedVerifyPath = verifyOutExplicit
          ? resolve(
              outputPathForScanTarget(
                verifyOutExplicit,
                plan.reportTargetSlug,
                targetPlans.length,
              ),
            )
          : ypqcAutoVerifyReportPath(plan.reportTargetSlug);
        const verifyDoc = buildVerifyResult(result, {
          baselineFile: baselineResolved,
          status: added.length === 0 ? "pass" : "fail",
          addedCount: added.length,
          annotations,
        });
        writeFileSync(savedVerifyPath, renderVerifyJson(verifyDoc));
        printVerifyResult(
          reporter,
          result,
          added,
          annotations,
          formatBannerWorkspaceRelativePath(savedVerifyPath),
        );
      } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
        process.exitCode = 1;
        return;
      }
    }

    if (verifyFailed) process.exitCode = 1;
    return;
  }

  if (cmd === "scan") {
    if (positional.length > 0) {
      scanUsage();
      process.exitCode = 1;
      return;
    }
    const scanPath = flagStr(flags, "path");
    const gitSource = flagStr(flags, "git");
    const tlsUrls = collectScanUrls(flags);
    if (scanPath && gitSource) {
      console.error("Use either --path/-p or --git/-g, not both.");
      process.exitCode = 1;
      return;
    }
    const probes = probeScanOptions(flags);
    const hasProbes = hasStandaloneProbes(tlsUrls, probes);
    if (!scanPath && !hasProbes && !gitSource) {
      scanUsage();
      return;
    }
    const policy = resolvePolicyPack(flags);
    const formatRaw = flagStr(flags, "format") ?? flagStr(flags, "f");
    const format = formatRaw ? parseScanFormat(formatRaw) : undefined;
    if (formatRaw && !format) {
      scanUsage();
      process.exitCode = 1;
      return;
    }
    const out = flagStr(flags, "output") ?? flagStr(flags, "o");
    if (out && !format) {
      scanUsage();
      process.exitCode = 1;
      return;
    }
    const maxDepth = resolveScanMaxDepthFlag(flags);
    if (maxDepth === undefined) {
      scanUsage();
      process.exitCode = 1;
      return;
    }

    const excludeGlobs = collectExcludeGlobs(flags);
    const targetPlans = buildScanTargetPlans({
      scanPath,
      gitSource,
      urlInputs: tlsUrls,
      tlsLogPath: probes.tlsLogPath,
      auditLocalKeys: probes.auditLocalKeys,
    });
    if (format && !out && targetPlans.length > 1) {
      console.error(
        "Multiple scan targets: use -o for export files, or omit -f for auto-saved CBOM reports.",
      );
      process.exitCode = 1;
      return;
    }
    if (gitSource) ensureYangPqcWorkspace();

    let scanExitFailed = false;

    for (const plan of targetPlans) {
      const probeOnly = !plan.filesystemScan;
      printScanBanner(scanBannerForPlan(plan, { version: currentVersion(), policy }));

      const reporter = createScanReporter({
        scanRoot: plan.root,
        discoverySteps: discoveryStepsForPlan(plan),
        scanSteps: scanStepsForPlan(plan),
      });

      let result: ScanResult;
      try {
        result = await runScan({
          root: plan.root,
          policyPack: policy,
          maxDepth,
          excludeGlobs,
          filesystemScan: plan.filesystemScan,
          reportUrl: plan.reportUrl,
          gitSource: plan.gitSource,
          reporter,
          tlsUrls: plan.tlsUrls,
          sshUrls: plan.sshUrls,
          tlsLogPath: plan.tlsLogPath,
          auditLocalKeys: plan.auditLocalKeys,
          excludeScopes: probes.excludeScopes,
          failOn: probes.failOn,
          failOnPosture: probes.failOnPosture,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        printScanResultFailed(message);
        process.exitCode = 1;
        return;
      }

      if (scanShouldFail(result.findings, probes.failOn, probes.failOnPosture)) {
        scanExitFailed = true;
      }

      try {
        if (out && format) {
          const outPath = outputPathForScanTarget(out, plan.reportTargetSlug, targetPlans.length);
          assertOutputExtension(outPath, format);
          const body = renderScanOutput(result, format);
          writeFileSync(resolve(outPath), body);
          printScanResultHeading(reporter);
          console.log(`Wrote ${outPath}`);
        } else if (format) {
          process.stdout.write(renderScanOutput(result, format));
        } else {
          ensureYangPqcWorkspace();
          const savedReportPath = ypqcAutoReportPath(plan.reportTargetSlug);
          writeFileSync(savedReportPath, renderScanOutput(result, "json"));
          printScanResultHeading(reporter);
          printScanSummary(result, {
            savedReportPath,
            includePackageColumn: probeOnly ? false : undefined,
          });
        }
      } catch (err) {
        console.error(err instanceof Error ? err.message : String(err));
        process.exitCode = 1;
        return;
      }
    }

    if (scanExitFailed) process.exitCode = 1;
    return;
  }

  if (cmd === "web") {
    if (positional.length > 0) {
      webUsage();
      process.exitCode = 1;
      return;
    }
    try {
      const port = parseWebPort(flags);
      const webDebug = flags.get("debug") === true;
      if (flags.get("reset") === true) {
        const removed = resetWebDb();
        if (removed) console.log("Removed web database (fresh workspace).");
      } else if (flags.get("clear-data") === true) {
        const cleared = clearWebProjectsAndScans();
        if (cleared) console.log("Cleared projects and scans from web database.");
      }
      let stopUiWatch: (() => void) | undefined;
      if (webDebug) {
        const dbg = (msg: string) => console.error(`[web:debug] ${msg}`);
        stopUiWatch = await startWebDebugUi(dbg);
        dbg("API request logging on; hard-refresh browser after UI rebuild");
      }
      const handle = await startWebServer(port, process.cwd(), { debug: webDebug });
      printCliBanner("root");
      console.log(`yang-pqc web listening on http://127.0.0.1:${handle.port}`);
      console.log(`SQLite: ${handle.dbPath}`);
      if (webDebug) console.error("[web:debug] mode on (--debug)");
      console.log("Press Ctrl+C to stop.");
      await new Promise<void>((resolve) => {
        process.on("SIGINT", () => resolve());
        process.on("SIGTERM", () => resolve());
      });
      stopUiWatch?.();
      await handle.close();
    } catch (err) {
      console.error(err instanceof Error ? err.message : String(err));
      process.exitCode = 1;
    }
    return;
  }

  rootUsage();
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});