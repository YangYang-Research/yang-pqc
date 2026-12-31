import { resolve } from "node:path";
import { scanFilesystemRoot } from "../scan-target.js";
import { displayPathUnderScanRoot } from "../scan/scan-root.js";
import { formatFindingsTable, formatVerifyFindingsTable } from "./findings-table.js";
import type { FindingBaselineAnnotation } from "../types.js";
import { defaultFindingsTableMaxRows } from "./table-limit.js";
import type { CbomFinding, ScanReporter } from "../types.js";
import type { ScanResult, ScanSummary } from "../types.js";

const DIM = process.stderr.isTTY ? "\x1b[2m" : "";
const BOLD = process.stderr.isTTY ? "\x1b[1m" : "";
const GREEN = process.stderr.isTTY ? "\x1b[32m" : "";
const RED = process.stderr.isTTY ? "\x1b[31m" : "";
const YELLOW = process.stderr.isTTY ? "\x1b[33m" : "";
const CYAN = process.stderr.isTTY ? "\x1b[36m" : "";
const RESET = process.stderr.isTTY ? "\x1b[0m" : "";

function err(line = ""): void {
  console.error(line);
}

/** Figlet "Rectangles" — Yang-PQC */
const BANNER_ASCII = [
  " __ __                 _____ _____ _____ ",
  "|  |  |___ ___ ___ ___|  _  |     |     |",
  "|_   _| .'|   | . |___|   __|  |  |   --|",
  "  |_| |__,|_|_|_  |   |__|  |__  _|_____|",
  "              |___|            |__|      ",
];

function bannerFrame(version: string): string[] {
  const title = `Yang Post-Quantum Cryptography v${version}`;
  const innerW = 62;
  const rtrim = (s: string) => s.replace(/\s+$/, "");
  const artLines = BANNER_ASCII.map(rtrim);
  const artW = Math.max(...artLines.map((l) => l.length));
  const artLeft = Math.max(0, Math.floor((innerW - artW) / 2));

  const centerLine = (text: string) => {
    const left = Math.max(0, Math.floor((innerW - text.length) / 2));
    return " ".repeat(left) + text + " ".repeat(Math.max(0, innerW - left - text.length));
  };

  const top = `╭${"─".repeat(innerW)}╮`;
  const bot = `╰${"─".repeat(innerW)}╯`;
  const blank = `│${" ".repeat(innerW)}│`;
  const artRow = (line: string) => {
    const body = " ".repeat(artLeft) + line + " ".repeat(innerW - artLeft - line.length);
    return `│${body}│`;
  };

  return [
    top,
    blank,
    ...artLines.map((l) => artRow(l)),
    blank,
    `│${centerLine(title)}│`,
    blank,
    bot,
  ];
}

export function printScanBanner(opts: {
  version: string;
  workingFolder: string;
  /** Filesystem scan root; omit when `url` is set (URL-only `-u/--url`). */
  root?: string;
  /** Target URL(s) for URL-only `-u/--url` (replaces Path line). */
  url?: string;
  policy: string;
  /** GitHub/GitLab remote when scanning with `-g/--git`. */
  repo?: string;
  /** Snapshot JSON when running `verify`. */
  baseline?: string;
}): void {
  err();
  for (const line of bannerFrame(opts.version)) {
    err(`${CYAN}${line}${RESET}`);
  }
  err(`${"─".repeat(64)}`);
  err();
  err();
  err(`${BOLD}Working folder${RESET}  ${opts.workingFolder}`);
  if (opts.repo) err(`${BOLD}Repo${RESET}            ${opts.repo}`);
  if (opts.url) err(`${BOLD}Url${RESET}             ${opts.url}`);
  else if (opts.root !== undefined) err(`${BOLD}Path${RESET}            ${opts.root}`);
  if (opts.baseline) err(`${BOLD}Baseline${RESET}        ${opts.baseline}`);
  err(`${BOLD}Policy${RESET}          ${opts.policy}`);
  err();
}

/** Repo walk phases (execution order in `runScan`). */
export const FILESYSTEM_SCAN_STEPS = [
  "source-code",
  "config",
  "ssh-config",
  "infra-config",
  "ast",
  "key-material",
  "secret-material",
  "dependencies",
] as const;

/** Scan-section steps for this run (remote probes after walk). */
export function buildScanSteps(opts: {
  filesystem?: boolean;
  auditLocalKeys?: boolean;
  tls?: boolean;
  tlsLog?: boolean;
  jwks?: boolean;
}): string[] {
  const steps: string[] = [];
  if (opts.filesystem) steps.push(...FILESYSTEM_SCAN_STEPS);
  if (opts.auditLocalKeys) steps.push("local-ssh-keys");
  if (opts.tls) steps.push("tls-endpoint", "tls-pq-offer");
  if (opts.tlsLog) steps.push("tls-log");
  if (opts.jwks) steps.push("jwks");
  return steps;
}

/** In-progress line (`[→]`). */
const SCAN_PHASE_ACTIVE: Record<string, string> = {
  "source-code": "Source code scanning",
  config: "Config file scanning",
  "ssh-config": "OpenSSH config scanning",
  "infra-config": "Server TLS config scanning",
  ast: "AST scanning",
  "key-material": "Key material scanning",
  "secret-material": "Secret material scanning",
  dependencies: "Dependency scanning",
  "local-ssh-keys": "Local ~/.ssh audit",
  "tls-endpoint": "TLS endpoint probing",
  "tls-pq-offer": "PQ TLS offer probe",
  "tls-log": "TLS session log parsing",
  jwks: "JWKS / OIDC discovery",
};

/** Success line (`[✓]`). */
const SCAN_PHASE_COMPLETE: Record<string, string> = {
  "source-code": "Source code scan complete",
  config: "Config file scan complete",
  "ssh-config": "OpenSSH config scan complete",
  "infra-config": "Server TLS config scan complete",
  ast: "AST scan complete",
  "key-material": "Key material scan complete",
  "secret-material": "Secret material scan complete",
  dependencies: "Dependency scan complete",
  "local-ssh-keys": "Local ~/.ssh audit complete",
  "tls-endpoint": "TLS endpoint probe complete",
  "tls-pq-offer": "PQ TLS offer probe complete",
  "tls-log": "TLS session log parse complete",
  jwks: "JWKS probe complete",
};

const SCAN_PHASE_FAILED: Record<string, string> = {
  "source-code": "Source code scan failed",
  config: "Config file scan failed",
  "ssh-config": "OpenSSH config scan failed",
  "infra-config": "Server TLS config scan failed",
  ast: "AST scan failed",
  "key-material": "Key material scan failed",
  "secret-material": "Secret material scan failed",
  dependencies: "Dependency scan failed",
  "local-ssh-keys": "Local ~/.ssh audit failed",
  "tls-endpoint": "TLS endpoint probe failed",
  "tls-pq-offer": "PQ TLS offer probe failed",
  "tls-log": "TLS session log parse failed",
  jwks: "JWKS probe failed",
};

export function buildDiscoverySteps(opts: {
  git?: boolean;
  walk?: boolean;
  tls?: boolean;
  ssh?: boolean;
}): string[] {
  const steps: string[] = [];
  if (opts.git) steps.push("git-fetch");
  if (opts.walk) steps.push("discovery");
  if (opts.tls) steps.push("tls-connecting", "tls-connected");
  if (opts.ssh) steps.push("ssh-connecting", "ssh-connected");
  return steps;
}

function discoveryStepPrefix(phaseId: string, discoverySteps: readonly string[]): string {
  const i = discoverySteps.indexOf(phaseId);
  if (i < 0) return "";
  return `${DIM}[${i + 1}/${discoverySteps.length}]${RESET} `;
}

function discoveryPhaseActiveLabel(phaseId: string): string {
  switch (phaseId) {
    case "git-fetch":
      return "Fetching git repository...";
    case "discovery":
      return "Walking repository tree...";
    case "tls-connecting":
      return "Connecting...";
    case "tls-connected":
      return "Connected";
    case "ssh-connecting":
      return "SSH KEX probe...";
    case "ssh-connected":
      return "SSH probe complete";
    default:
      return phaseId;
  }
}

function discoveryPhaseDoneLabel(phaseId: string): string {
  switch (phaseId) {
    case "git-fetch":
      return "Repository fetched";
    case "discovery":
      return "Walk complete";
    case "tls-connecting":
      return "Connected";
    case "tls-connected":
      return "Protocol & Cipher";
    case "ssh-connecting":
      return "SSH KEX probe";
    case "ssh-connected":
      return "SSH algorithms";
    default:
      return "Complete";
  }
}

function isDiscoveryPhase(phaseId: string, discoverySteps: readonly string[]): boolean {
  return discoverySteps.includes(phaseId);
}

const POST_PROCESS_PHASE = "post-process";

/** `verify` command only — compared to baseline after post-process. */
export const BASELINE_VERIFY_PHASE = "baseline-verify";

function scanPhaseActiveLabel(phaseId: string): string {
  return SCAN_PHASE_ACTIVE[phaseId] ?? phaseId;
}

function scanPhaseCompleteLabel(phaseId: string): string {
  return SCAN_PHASE_COMPLETE[phaseId] ?? phaseId;
}

function scanPhaseFailedLabel(phaseId: string): string {
  return SCAN_PHASE_FAILED[phaseId] ?? `${phaseId} failed`;
}

function scanStepPrefix(phaseId: string, scanSteps: readonly string[]): string {
  const i = scanSteps.indexOf(phaseId);
  if (i < 0) return "";
  return `${DIM}[${i + 1}/${scanSteps.length}]${RESET} `;
}

const SECTION_INDENT = "  ";
const PROGRESS_INDENT = "      ";
const PROGRESS_THROTTLE_MS = 80;

function clipScanPath(fullPath: string, maxWidth: number): string {
  const t = fullPath.replace(/\s+/g, " ").trim();
  if (t.length <= maxWidth) return t;
  const head = Math.max(24, Math.floor(maxWidth * 0.45));
  const tail = maxWidth - head - 1;
  return `${t.slice(0, head)}…${t.slice(-tail)}`;
}

export function createScanReporter(opts: {
  scanRoot: string;
  /** Ordered Discovery phases (git fetch, walk, TLS connect, …). */
  discoverySteps?: readonly string[];
  /** Ordered Scan-section phases for this run (`buildScanSteps`). */
  scanSteps?: readonly string[];
}): ScanReporter {
  let scanRoot = resolve(opts.scanRoot);
  const discoverySteps =
    opts.discoverySteps && opts.discoverySteps.length > 0
      ? opts.discoverySteps
      : buildDiscoverySteps({ walk: true });
  const scanSteps =
    opts.scanSteps && opts.scanSteps.length > 0
      ? opts.scanSteps
      : buildScanSteps({ filesystem: true });
  const timings = new Map<string, number>();
  let progressActive = false;
  let lastProgressPath = "";
  let lastProgressAt = 0;
  let pendingProgressPath: string | null = null;
  let progressFlushTimer: ReturnType<typeof setTimeout> | null = null;
  let discoverySectionOpen = false;
  let scanSectionOpen = false;
  let processingSectionOpen = false;
  let verifySectionOpen = false;

  const writeProgressLine = (fullPath: string): void => {
    if (!process.stderr.isTTY) return;
    const cols = process.stderr.columns ?? 100;
    const maxChars = Math.max(48, cols - PROGRESS_INDENT.length);
    const clipped = clipScanPath(fullPath, maxChars);
    const line = `${PROGRESS_INDENT}${clipped}`;
    process.stderr.write(`\x1b[2K\r${DIM}${line}${RESET}`);
    progressActive = true;
  };

  const flushProgressPending = (force = false): void => {
    if (!process.stderr.isTTY) return;
    if (progressFlushTimer) {
      clearTimeout(progressFlushTimer);
      progressFlushTimer = null;
    }
    const full = pendingProgressPath;
    if (!full || (!force && full === lastProgressPath)) {
      pendingProgressPath = null;
      return;
    }
    pendingProgressPath = null;
    lastProgressPath = full;
    lastProgressAt = Date.now();
    writeProgressLine(full);
  };

  const openDiscoverySection = (): void => {
    if (discoverySectionOpen) return;
    err(`${BOLD}Discovery${RESET}`);
    discoverySectionOpen = true;
  };

  const openScanSection = (): void => {
    if (scanSectionOpen) return;
    err();
    err(`${BOLD}Scan${RESET}`);
    scanSectionOpen = true;
  };

  const openProcessingSection = (): void => {
    if (processingSectionOpen) return;
    err();
    err(`${BOLD}Post-Processing${RESET}`);
    processingSectionOpen = true;
  };

  const openVerifySection = (): void => {
    if (verifySectionOpen) return;
    err();
    err(`${BOLD}Verify${RESET}`);
    verifySectionOpen = true;
  };

  return {
    phase(phaseId, _detail) {
      this.clearProgress();
      timings.set(phaseId, Date.now());

      if (isDiscoveryPhase(phaseId, discoverySteps)) {
        openDiscoverySection();
        // tls-connected: session already up after probe — show one ✓ Connected, not [→] Connected
        if (phaseId === "tls-connected") return;
        const step = discoveryStepPrefix(phaseId, discoverySteps);
        err(
          `${SECTION_INDENT}${step}${GREEN}[→]${RESET} ${discoveryPhaseActiveLabel(phaseId)}`,
        );
        return;
      }

      if (phaseId === POST_PROCESS_PHASE) {
        openProcessingSection();
        err(`${SECTION_INDENT}${GREEN}[→]${RESET} Deduplicating findings...`);
        return;
      }

      if (phaseId === BASELINE_VERIFY_PHASE) {
        openVerifySection();
        err(`${SECTION_INDENT}${GREEN}[→]${RESET} Verifying against baseline...`);
        return;
      }

      openScanSection();
      const step = scanStepPrefix(phaseId, scanSteps);
      err(`${SECTION_INDENT}${step}${GREEN}[→]${RESET} ${scanPhaseActiveLabel(phaseId)}...`);
    },
    phaseDone(phaseId, findingCount, detail) {
      flushProgressPending(true);
      this.clearProgress();
      const t0 = timings.get(phaseId);
      const ms = t0 != null ? `${DIM} (${Date.now() - t0}ms)${RESET}` : "";

      if (isDiscoveryPhase(phaseId, discoverySteps)) {
        const step = discoveryStepPrefix(phaseId, discoverySteps);
        const extra = detail ? ` ${DIM}(${detail})${RESET}` : "";
        if (phaseId === "discovery") {
          const unit = `${findingCount} file${findingCount === 1 ? "" : "s"}`;
          err(
            `${SECTION_INDENT}${step}${GREEN}[✓]${RESET} ${discoveryPhaseDoneLabel(phaseId)} ${DIM}— ${unit}${RESET}${extra}${ms}`,
          );
          return;
        }
        err(
          `${SECTION_INDENT}${step}${GREEN}[✓]${RESET} ${discoveryPhaseDoneLabel(phaseId)}${extra}${ms}`,
        );
        return;
      }

      if (phaseId === POST_PROCESS_PHASE) {
        const unit = `${findingCount} finding${findingCount === 1 ? "" : "s"}`;
        const extra = detail ? ` ${DIM}(${detail})${RESET}` : "";
        err(
          `${SECTION_INDENT}${GREEN}[✓]${RESET} Deduplicate complete ${DIM}— ${unit}${RESET}${extra}${ms}`,
        );
        return;
      }

      if (phaseId === BASELINE_VERIFY_PHASE) {
        const unit = `${findingCount} finding${findingCount === 1 ? "" : "s"}`;
        const extra = detail ? ` ${DIM}— ${detail}${RESET}` : "";
        err(
          `${SECTION_INDENT}${GREEN}[✓]${RESET} Baseline verify complete ${DIM}— ${unit}${RESET}${extra}${ms}`,
        );
        return;
      }

      const step = scanStepPrefix(phaseId, scanSteps);
      const unit = `${findingCount} raw hit${findingCount === 1 ? "" : "s"}`;
      const extra = detail ? ` ${DIM}(${detail})${RESET}` : "";
      err(
        `${SECTION_INDENT}${step}${GREEN}[✓]${RESET} ${scanPhaseCompleteLabel(phaseId)} ${DIM}— ${unit}${RESET}${extra}${ms}`,
      );
    },
    phaseFail(phaseId, message) {
      flushProgressPending(true);
      this.clearProgress();
      const tail = message ? ` ${DIM}— ${message}${RESET}` : "";

      if (isDiscoveryPhase(phaseId, discoverySteps)) {
        const step = discoveryStepPrefix(phaseId, discoverySteps);
        const fail =
          phaseId === "git-fetch"
            ? "Repository fetch failed"
            : phaseId === "discovery"
              ? "Walk failed"
              : phaseId === "tls-connecting"
                ? "Connection failed"
                : "TLS session failed";
        err(`${SECTION_INDENT}${step}${RED}[✗]${RESET} ${fail}${tail}`);
        return;
      }

      if (phaseId === POST_PROCESS_PHASE) {
        openProcessingSection();
        err(`${SECTION_INDENT}${RED}[✗]${RESET} Deduplicate failed${tail}`);
        return;
      }

      if (phaseId === BASELINE_VERIFY_PHASE) {
        openVerifySection();
        err(`${SECTION_INDENT}${RED}[✗]${RESET} Baseline verify failed${tail}`);
        return;
      }

      openScanSection();
      const step = scanStepPrefix(phaseId, scanSteps);
      err(
        `${SECTION_INDENT}${step}${RED}[✗]${RESET} ${scanPhaseFailedLabel(phaseId)}${tail}`,
      );
    },
    progress(relativePath) {
      if (!process.stderr.isTTY) return;
      const full = displayPathUnderScanRoot(scanRoot, relativePath);
      if (full === lastProgressPath) return;
      pendingProgressPath = full;
      const now = Date.now();
      const elapsed = now - lastProgressAt;
      if (elapsed >= PROGRESS_THROTTLE_MS) {
        flushProgressPending(true);
        return;
      }
      if (!progressFlushTimer) {
        progressFlushTimer = setTimeout(() => {
          progressFlushTimer = null;
          flushProgressPending(true);
        }, PROGRESS_THROTTLE_MS - elapsed);
      }
    },
    clearProgress() {
      if (progressFlushTimer) {
        clearTimeout(progressFlushTimer);
        progressFlushTimer = null;
      }
      pendingProgressPath = null;
      if (progressActive && process.stderr.isTTY) {
        process.stderr.write("\x1b[2K\r");
        progressActive = false;
      }
      lastProgressPath = "";
    },
    note(message) {
      this.clearProgress();
      err(`${SECTION_INDENT}${DIM}[·]${RESET} ${message}`);
    },
    setScanRoot(next: string) {
      scanRoot = resolve(next);
      lastProgressPath = "";
    },
  };
}

export function printScanResultHeading(reporter?: ScanReporter): void {
  reporter?.clearProgress();
  if (process.stderr.isTTY) {
    process.stderr.write("\n");
  }
  err();
  err(`${BOLD}Result${RESET}`);
}

export function printScanResultFailed(message?: string): void {
  err();
  err(`${BOLD}Result${RESET}`);
  const tail = message ? ` ${DIM}— ${message}${RESET}` : "";
  err(`  ${RED}Failed${RESET}${tail}`);
}

export type ScanResultStatusKind = "pass" | "review" | "fail";

export function scanResultStatus(summary: ScanSummary): {
  kind: ScanResultStatusKind;
  label: string;
} {
  if (summary.total === 0) return { kind: "pass", label: "Pass" };
  if (summary.by_priority.P1 > 0) return { kind: "fail", label: "Fail" };
  return { kind: "review", label: "Review" };
}

export function formatScanDuration(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) return "—";
  if (ms < 1000) return `${Math.round(ms)}ms`;
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const totalSec = Math.round(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return sec > 0 ? `${min}m ${sec}s` : `${min}m`;
}

function formatScanResultHeadline(summary: ScanSummary, durationMs?: number): string {
  const { kind, label } = scanResultStatus(summary);
  const n = summary.total;
  const unit = `${n} finding${n === 1 ? "" : "s"}`;
  const time =
    durationMs != null
      ? ` ${DIM}·${RESET} ${formatScanDuration(durationMs)}`
      : "";
  if (process.stderr.isTTY) {
    const icon =
      kind === "pass"
        ? `${GREEN}[✓]${RESET}`
        : kind === "fail"
          ? `${RED}[✗]${RESET}`
          : `${YELLOW}[!]${RESET}`;
    const score =
      summary.quantum_readiness_score != null
        ? ` ${DIM}·${RESET} PQC score ${summary.quantum_readiness_score}/100`
        : "";
    const dynamic =
      summary.unresolved_dynamic?.total
        ? ` ${DIM}·${RESET} ${summary.unresolved_dynamic.total} dynamic crypto (unresolved)`
        : "";
    return `${SECTION_INDENT}${icon} ${label} ${DIM}-${RESET} ${unit}${score}${dynamic}${time}`;
  }
  const tag = kind === "pass" ? "[PASS]" : kind === "fail" ? "[FAIL]" : "[WARN]";
  const timePlain = durationMs != null ? ` · ${formatScanDuration(durationMs)}` : "";
  const scorePlain =
    summary.quantum_readiness_score != null
      ? ` · PQC score ${summary.quantum_readiness_score}/100`
      : "";
  const dynamicPlain = summary.unresolved_dynamic?.total
    ? ` · ${summary.unresolved_dynamic.total} dynamic crypto (unresolved)`
    : "";
  return `${SECTION_INDENT}${tag} ${label} - ${unit}${scorePlain}${dynamicPlain}${timePlain}`;
}

export function formatScanSummary(
  result: ScanResult,
  opts?: {
    savedReportPath?: string;
    extraWrote?: string[];
    includePackageColumn?: boolean;
  },
): string {
  const s = result.summary;
  const headline = formatScanResultHeadline(s, result.duration_ms);
  const table = formatFindingsTable(result.findings, {
    scanRoot: scanFilesystemRoot(result.target),
    indent: SECTION_INDENT,
    maxRows: defaultFindingsTableMaxRows(),
    includePackageColumn: opts?.includePackageColumn,
  });
  const lines = [headline, "", table.text];
  if (table.omitted > 0) {
    lines.push(
      "",
      `${SECTION_INDENT}${DIM}Shown ${table.shown} of ${table.total} findings (highest priority first).${RESET}`,
    );
  }
  if (opts?.savedReportPath) {
    const savedLine = process.stderr.isTTY
      ? `${SECTION_INDENT}${GREEN}[→]${RESET} Report saved: ${opts.savedReportPath}`
      : `${SECTION_INDENT}Report saved: ${opts.savedReportPath}`;
    if (table.omitted === 0) lines.push("");
    lines.push(savedLine);
  }
  if (opts?.extraWrote?.length) {
    lines.push("", "Wrote:", ...opts.extraWrote.map((p) => `  ${p}`));
  }
  return lines.join("\n");
}

export function printScanSummary(
  result: ScanResult,
  opts?: {
    savedReportPath?: string;
    extraWrote?: string[];
    includePackageColumn?: boolean;
  },
): void {
  for (const line of formatScanSummary(result, opts).split("\n")) {
    err(line);
  }
}

export function printVerifyResult(
  reporter: ScanReporter | undefined,
  result: ScanResult,
  added: readonly CbomFinding[],
  annotations: readonly FindingBaselineAnnotation[],
  savedReportPath?: string,
): void {
  printScanResultHeading(reporter);
  const time =
    result.duration_ms != null
      ? ` ${DIM}·${RESET} ${formatScanDuration(result.duration_ms)}`
      : "";

  if (added.length === 0) {
    const n = result.findings.length;
    const unit = `${n} finding${n === 1 ? "" : "s"}`;
    if (process.stderr.isTTY) {
      err(
        `${SECTION_INDENT}${GREEN}[✓]${RESET} Pass ${DIM}—${RESET} ${unit} match baseline${time}`,
      );
    } else {
      err(
        `${SECTION_INDENT}[PASS] Pass - ${unit} match baseline${result.duration_ms != null ? ` · ${formatScanDuration(result.duration_ms)}` : ""}`,
      );
    }
  } else {
    const n = added.length;
    const unit = `${n} new finding${n === 1 ? "" : "s"}`;
    if (process.stderr.isTTY) {
      err(`${SECTION_INDENT}${RED}[✗]${RESET} Fail ${DIM}—${RESET} ${unit}${time}`);
    } else {
      err(
        `${SECTION_INDENT}[FAIL] Fail - ${unit}${result.duration_ms != null ? ` · ${formatScanDuration(result.duration_ms)}` : ""}`,
      );
    }
  }

  const table = formatVerifyFindingsTable([...result.findings], annotations, {
    scanRoot: scanFilesystemRoot(result.target),
    indent: SECTION_INDENT,
    maxRows: defaultFindingsTableMaxRows(),
  });
  err("");
  for (const line of table.text.split("\n")) {
    err(line);
  }
  if (table.omitted > 0) {
    err("");
    err(
      `${SECTION_INDENT}${DIM}Shown ${table.shown} of ${table.total} findings (highest priority first).${RESET}`,
    );
  }
  if (savedReportPath) {
    const savedLine = process.stderr.isTTY
      ? `${SECTION_INDENT}${GREEN}[→]${RESET} Report saved: ${savedReportPath}`
      : `${SECTION_INDENT}Report saved: ${savedReportPath}`;
    err("");
    err(savedLine);
  }
}