#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { runScan } from "./scan/index.js";
import { writeBaseline, readBaseline, verifyAgainstBaseline } from "./baseline.js";
import { renderMarkdown } from "./report/markdown.js";
import { renderCycloneDx } from "./report/cyclonedx.js";
import { renderSarif } from "./report/sarif.js";
import { diffScanResults } from "./diff.js";
import { currentVersion, runUpdateCheck, runUpdate } from "./cli/update.js";
import type { ScanResult } from "./types.js";

function usage(): void {
  console.log(`yang-pqc-scan — PQC / CBOM scanner (@yangyangxresearch/yang-pqc-scan)

Usage:
  yang-pqc-scan scan <root> [options]
  yang-pqc-scan baseline create <root> -o <file>
  yang-pqc-scan verify <root> --baseline <file>
  yang-pqc-scan diff <old.json> <new.json>
  yang-pqc-scan update-check [--tag latest] [--json]
  yang-pqc-scan update [--tag latest] [--yes]
  yang-pqc-scan version

Scan options:
  --policy <pack>     Policy pack id (default: default)
  -o, --output <file> CBOM JSON output (default: stdout)
  --report <file>     Markdown report
  --cyclonedx <file>  CycloneDX 1.6 JSON
  --sarif <file>      SARIF 2.1
  --skip-deps         Skip dependency layer
  --deps-only         Only dependency layer
  --cert-dir <path>   Scan PEM certs (PQC review)
  --exclude <glob>    Extra ripgrep exclude (repeatable)
`);
}

function parseArgs(argv: string[]): {
  cmd: string;
  positional: string[];
  flags: Map<string, string | boolean>;
} {
  const flags = new Map<string, string | boolean>();
  const positional: string[] = [];
  let cmd = "";
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--") continue;
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith("-")) {
        flags.set(key, next);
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
      }
    } else if (!cmd) {
      cmd = a;
    } else {
      positional.push(a);
    }
  }
  return { cmd, positional, flags };
}

function flagStr(flags: Map<string, string | boolean>, name: string): string | undefined {
  const v = flags.get(name);
  return typeof v === "string" ? v : undefined;
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.length === 0 || argv.includes("-h") || argv.includes("--help")) {
    usage();
    return;
  }

  const { cmd, positional, flags } = parseArgs(argv);

  if (cmd === "version" || flags.get("version") === true) {
    console.log(currentVersion());
    return;
  }

  if (cmd === "update-check") {
    const code = await runUpdateCheck(flagStr(flags, "tag") ?? "latest", flags.get("json") === true);
    process.exitCode = code;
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
    const result = runScan({
      root,
      policyPack: flagStr(flags, "policy") ?? "default",
      skipDeps: false,
    });
    writeBaseline(resolve(out), result.findings);
    console.log(`Wrote ${result.findings.length} findings to ${out}`);
    return;
  }

  if (cmd === "verify") {
    const root = positional[0];
    const baseline = flagStr(flags, "baseline");
    if (!root || !baseline) throw new Error("Usage: verify <root> --baseline <file>");
    const result = runScan({
      root,
      policyPack: flagStr(flags, "policy") ?? "default",
      skipDeps: flags.get("skip-deps") === true,
    });
    const added = verifyAgainstBaseline(result.findings, readBaseline(resolve(baseline)));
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
    const root = positional[0] ?? ".";
    const excludes: string[] = [];
    for (const [k, v] of flags) {
      if (k === "exclude" && typeof v === "string") excludes.push(v);
    }
    const result = runScan({
      root,
      policyPack: flagStr(flags, "policy") ?? "default",
      skipDeps: flags.get("skip-deps") === true,
      depsOnly: flags.get("deps-only") === true,
      certDir: flagStr(flags, "cert-dir"),
      excludeGlobs: excludes,
    });

    const json = `${JSON.stringify(result, null, 2)}\n`;
    const out = flagStr(flags, "output") ?? flagStr(flags, "o");
    if (out) writeFileSync(resolve(out), json);
    else process.stdout.write(json);

    const report = flagStr(flags, "report");
    if (report) writeFileSync(resolve(report), renderMarkdown(result));
    const cdx = flagStr(flags, "cyclonedx");
    if (cdx) writeFileSync(resolve(cdx), `${JSON.stringify(renderCycloneDx(result), null, 2)}\n`);
    const sarif = flagStr(flags, "sarif");
    if (sarif) writeFileSync(resolve(sarif), `${JSON.stringify(renderSarif(result), null, 2)}\n`);
    return;
  }

  usage();
  process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});