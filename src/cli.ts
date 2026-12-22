#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { runScan } from "./scan/index.js";
import { parseScanMaxDepth } from "./scan/depth.js";
import { writeBaseline, readBaseline, verifyAgainstBaseline } from "./baseline.js";
import { diffScanResults } from "./diff.js";
import { currentVersion, runUpdate } from "./cli/update.js";
import {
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
import { appendCliFlag, collectExcludeGlobs, type CliFlagValue } from "./cli/exclude-flags.js";
import { collectScanUrls } from "./cli/url-flags.js";
import { ensureYangPqcResultDir, ypqcAutoReportPath } from "./cli/auto-report.js";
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

  if (cmd === "baseline") {
    const sub = positional[0];
    const root = positional[1];
    const out = flagStr(flags, "o") ?? flagStr(flags, "output");
    if (sub !== "create" || !root || !out) {
      throw new Error("Usage: baseline create <root> -o <file>");
    }
    const maxDepth = resolveScanMaxDepthFlag(flags);
    if (maxDepth === undefined) {
      scanUsage();
      process.exitCode = 1;
      return;
    }
    const result = await runScan({
      root,
      policyPack: resolvePolicyPack(flags),
      maxDepth,
    });
    writeBaseline(resolve(out), result.findings);
    printCliBanner("root");
    console.log(`Wrote ${result.findings.length} findings to ${out}`);
    return;
  }

  if (cmd === "verify") {
    const root = positional[0];
    const baseline = flagStr(flags, "baseline");
    if (!root || !baseline) throw new Error("Usage: verify <root> --baseline <file>");
    const maxDepth = resolveScanMaxDepthFlag(flags);
    if (maxDepth === undefined) {
      scanUsage();
      process.exitCode = 1;
      return;
    }
    const result = await runScan({
      root,
      policyPack: resolvePolicyPack(flags),
      maxDepth,
    });
    const added = verifyAgainstBaseline(result.findings, readBaseline(resolve(baseline)));
    printCliBanner("root");
    if (added.length > 0) {
      console.error(`New PQC findings (${added.length}):`);
      for (const f of added) {
        const loc = f.location.line ? `${f.location.path}:${f.location.line}` : f.location.path;
        console.error(`  ${f.rule_id} ${loc}`);
      }
      process.exitCode = 1;
    } else {
      console.log(`OK — ${result.findings.length} findings match baseline`);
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
    const tlsUrls = collectScanUrls(flags);
    if (!scanPath && tlsUrls.length === 0) {
      scanUsage();
      return;
    }
    const root = resolve(scanPath ?? process.cwd());
    const filesystemScan = Boolean(scanPath);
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

    printScanBanner({
      version: currentVersion(),
      workingFolder: process.cwd(),
      root,
      policy,
    });

    const excludeGlobs = collectExcludeGlobs(flags);
    const reporter = createScanReporter({ scanRoot: root });
    let result;
    try {
      result = await runScan({
        root,
        policyPack: policy,
        maxDepth,
        excludeGlobs,
        tlsUrls: tlsUrls.length ? tlsUrls : undefined,
        filesystemScan,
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
        ensureYangPqcResultDir();
        const savedReportPath = ypqcAutoReportPath();
        writeFileSync(savedReportPath, renderScanOutput(result, "json"));
        printScanResultHeading(reporter);
        const urlOnlyTls = tlsUrls.length > 0 && !filesystemScan;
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