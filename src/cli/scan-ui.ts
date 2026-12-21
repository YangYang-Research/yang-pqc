import type { ScanReporter } from "../types.js";
import type { ScanResult } from "../types.js";

const DIM = process.stderr.isTTY ? "\x1b[2m" : "";
const BOLD = process.stderr.isTTY ? "\x1b[1m" : "";
const GREEN = process.stderr.isTTY ? "\x1b[32m" : "";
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
  const title = `Yang Post-Quantum Cryptography Scan  v${version}`;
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
  root: string;
  policy: string;
}): void {
  err();
  for (const line of bannerFrame(opts.version)) {
    err(`${CYAN}${line}${RESET}`);
  }
  err(`${"─".repeat(64)}`);
  err(`${BOLD}Path${RESET}     ${opts.root}`);
  err(`${BOLD}Policy${RESET}   ${opts.policy}`);
  err();
}

export function createScanReporter(): ScanReporter {
  const timings = new Map<string, number>();
  return {
    phase(name, detail) {
      timings.set(name, Date.now());
      const where = detail ? `${DIM}(${detail})${RESET}` : "";
      err(`${DIM}→${RESET} ${name}… ${where}`);
    },
    phaseDone(name, findingCount) {
      const t0 = timings.get(name);
      const ms = t0 != null ? ` ${DIM}${Date.now() - t0}ms${RESET}` : "";
      err(
        `${GREEN}✓${RESET} ${name}  ${findingCount} finding${findingCount === 1 ? "" : "s"}${ms}`,
      );
    },
    note(message) {
      err(`${DIM}·${RESET} ${message}`);
    },
  };
}

export function formatScanSummary(result: ScanResult, wrote?: string[]): string {
  const s = result.summary;
  const lines = [
    `Done — ${s.total} finding${s.total === 1 ? "" : "s"}`,
    `  P1: ${s.by_priority.P1}  ·  P2: ${s.by_priority.P2}  ·  P3: ${s.by_priority.P3}`,
    `  Post-quantum (shor_broken): ${s.shor_broken}  ·  code: ${s.by_source.code}  ·  deps: ${s.by_source.dependency}  ·  config: ${s.by_source.config}  ·  cert: ${s.by_source.cert}`,
  ];
  if (wrote?.length) {
    lines.push("", "Wrote:", ...wrote.map((p) => `  ${p}`));
  }
  return lines.join("\n");
}