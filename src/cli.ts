#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { runScan } from "./scan/index.js";
import { parseGitScanSource } from "./scan/git-clone.js";
import { parseScanMaxDepth } from "./scan/depth.js";
import { writeSnapshot, readSnapshot, verifyAgainstSnapshot } from "./snapshot.js";
import { diffScanResults } from "./diff.js";
import { currentVersion, runUpdate } from "./cli/update.js";
import {
  buildDiscoverySteps,
  createScanReporter,
  printScanBanner,
  printScanSummary,
  printScanResultFailed,
  printScanResultHeading,
} from "./cli/scan-ui.js";
import { getDefaultPolicyPack } from "./cli/policy-config.js";
import {
  policyUsage,
  runPolicyList,
  runPolicySetDefault,
  runPolicySetPolicyInteractive,
  runPolicyShow,
} from "./cli/policy-cmd.js";
import { scanUsage } from "./cli/scan-cmd.js";
import { snapshotUsage } from "./cli/snapshot-cmd.js";
import { verifyUsage } from "./cli/verify-cmd.js";
import { appendCliFlag, collectExcludeGlobs, type CliFlagValue } from "./cli/exclude-flags.js";
import { collectScanUrls } from "./cli/url-flags.js";
import {
  ensureYangPqcWorkspace,
  GIT_SCAN_BANNER_PATH,
  WORKSPACE_BANNER_PATH,
  ypqcAutoReportPath,
} from "./cli/auto-report.js";
import { printCliBanner } from "./cli/banner.js";
import { rootUsage } from "./cli/root-usage.js";
import {
  assertOutputExtension,
  parseScanFormat,
  renderScanOutput,
} from "./cli/scan-output.js";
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
        if (key === "exclude" || key === "url") appendCliFlag(flags, key, next);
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
      } else if (key === "s" && next) {
        flags.set("snapshot", next);
        i++;
      } else if (key === "c") {
        flags.set("create", true);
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
    if (cmd === "snapshot") {
      snapshotUsage();
      return;
    }
    if (cmd === "verify") {
      verifyUsage();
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
    const actions = [list, !!show, wantsSetPolicy].filter(Boolean).length;
    if (actions > 1) {
      policyUsage();
      process.exitCode = 1;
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
    if (positional.length > 0) {
      snapshotUsage();
      process.exitCode = 1;
      return;
    }
    const create = flags.get("create") === true;
    const scanPath = flagStr(flags, "path");
    const out = flagStr(flags, "o") ?? flagStr(flags, "output");
    if (!create || !scanPath || !out) {
      snapshotUsage();
      if (create || scanPath || out) process.exitCode = 1;
      return;
    }
    const policy = resolvePolicyPack(flags);
    const maxDepth = resolveScanMaxDepthFlag(flags);
    if (maxDepth === undefined) {
      snapshotUsage();
      process.exitCode = 1;
      return;
    }
    const root = resolve(scanPath);
    const excludeGlobs = collectExcludeGlobs(flags);

    printScanBanner({
      version: currentVersion(),
      workingFolder: WORKSPACE_BANNER_PATH,
      root,
      policy,
    });

    const result = await runScan({
      root,
      policyPack: policy,
      maxDepth,
      excludeGlobs,
    });
    writeSnapshot(resolve(out), policy, result.findings);
    console.log(`Wrote ${result.findings.length} findings to ${out}`);
    return;
  }

  if (cmd === "verify") {
    if (positional.length > 0) {
      verifyUsage();
      process.exitCode = 1;
      return;
    }
    const scanPath = flagStr(flags, "path");
    const snapshotFile = flagStr(flags, "snapshot");
    if (!scanPath || !snapshotFile) {
      verifyUsage();
      if (scanPath || snapshotFile) process.exitCode = 1;
      return;
    }
    const maxDepth = resolveScanMaxDepthFlag(flags);
    if (maxDepth === undefined) {
      verifyUsage();
      process.exitCode = 1;
      return;
    }
    const root = resolve(scanPath);
    const snapshotResolved = resolve(snapshotFile);
    const snapshot = readSnapshot(snapshotResolved);
    const excludeGlobs = collectExcludeGlobs(flags);

    printScanBanner({
      version: currentVersion(),
      workingFolder: WORKSPACE_BANNER_PATH,
      root,
      snapshot: snapshotResolved,
      policy: snapshot.policy,
    });

    const result = await runScan({
      root,
      policyPack: snapshot.policy,
      maxDepth,
      excludeGlobs,
    });
    const added = verifyAgainstSnapshot(result.findings, snapshot.counts);
    if (added.length > 0) {
      console.error(`New PQC findings (${added.length}):`);
      for (const f of added) {
        const loc = f.location.line ? `${f.location.path}:${f.location.line}` : f.location.path;
        console.error(`  ${f.rule_id} ${loc}`);
      }
      process.exitCode = 1;
    } else {
      console.log(`OK — ${result.findings.length} findings match snapshot`);
    }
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
    if (!scanPath && tlsUrls.length === 0 && !gitSource) {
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
    const root = resolve(scanPath ?? process.cwd());
    const filesystemScan = Boolean(scanPath || gitSource);
    const repo = gitSource ? parseGitScanSource(gitSource).display : undefined;
    if (gitSource) ensureYangPqcWorkspace();

    const urlOnlyTls = tlsUrls.length > 0 && !filesystemScan;
    printScanBanner({
      version: currentVersion(),
      workingFolder: WORKSPACE_BANNER_PATH,
      ...(urlOnlyTls
        ? { url: tlsUrls.join(", ") }
        : { root: gitSource ? GIT_SCAN_BANNER_PATH : root }),
      policy,
      repo,
    });

    const reporter = createScanReporter({
      scanRoot: root,
      discoverySteps: buildDiscoverySteps({
        git: Boolean(gitSource),
        walk: filesystemScan,
        tls: tlsUrls.length > 0,
      }),
    });

    let result;
    try {
      result = await runScan({
        root,
        policyPack: policy,
        maxDepth,
        excludeGlobs,
        tlsUrls: tlsUrls.length ? tlsUrls : undefined,
        filesystemScan,
        gitSource,
        reporter,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      printScanResultFailed(message);
      process.exitCode = 1;
      return;
    }

    try {
      if (out && format) {
        assertOutputExtension(out, format);
        const body = renderScanOutput(result, format);
        writeFileSync(resolve(out), body);
        printScanResultHeading(reporter);
        console.log(`Wrote ${out}`);
      } else if (format) {
        process.stdout.write(renderScanOutput(result, format));
      } else {
        ensureYangPqcWorkspace();
        const savedReportPath = ypqcAutoReportPath();
        writeFileSync(savedReportPath, renderScanOutput(result, "json"));
        printScanResultHeading(reporter);
        printScanSummary(result, {
          savedReportPath,
          includePackageColumn: urlOnlyTls ? false : undefined,
        });
      }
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