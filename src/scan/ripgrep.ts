import { spawn } from "node:child_process";
import { resolve } from "node:path";
import { isWithinScanRoot, toRelativeUnderScanRoot } from "./scan-root.js";
import type { PolicyRule } from "../types.js";
import { openFinding } from "../finding.js";
import { findingFingerprint, findingId } from "../fingerprint.js";
import type { CbomFinding } from "../types.js";
import { ripgrepExecutable } from "./rg-path.js";
import { buildPatternIndex, rulesMatchingLine, type PatternEntry } from "./pattern-index.js";
import { internString } from "./intern.js";
import type { ScanPathProgress } from "./progress.js";
import { isAllowlistedMatch } from "./allowlist-context.js";
import { hasClassicalPkCryptoUsage, isClassicalPkInventoryRule } from "./crypto-usage-gate.js";

const PATTERNS_PER_RG = 96;
const FILES_PER_RG = 512;
/** Stay under Windows CreateProcess 32767; Unix ARG_MAX is larger. */
const RG_CMDLINE_MAX = 24_000;

function quotedArgLen(s: string): number {
  return (/[\s"]/.test(s) ? s.length + 2 : s.length) + 1;
}

function rgCmdlineLen(exe: string, chunk: PatternEntry[], codeFiles: string[]): number {
  let n = quotedArgLen(exe);
  for (const a of rgArgs(chunk, codeFiles)) n += quotedArgLen(a);
  return n;
}

/** Split file list so `rg` argv stays under the OS command-line limit. */
export function chunkCodeFilesForRipgrep(
  exe: string,
  chunk: PatternEntry[],
  codeFiles: string[],
): string[][] {
  const out: string[][] = [];
  let batch: string[] = [];
  for (const file of codeFiles) {
    const next = batch.concat(file);
    if (
      batch.length &&
      (batch.length >= FILES_PER_RG || rgCmdlineLen(exe, chunk, next) > RG_CMDLINE_MAX)
    ) {
      out.push(batch);
      batch = [file];
    } else {
      batch = next;
    }
  }
  if (batch.length) out.push(batch);
  return out;
}

function buildFinding(
  rule: PolicyRule,
  root: string,
  file: string,
  line: number,
  snippet: string,
  match: string,
): CbomFinding | null {
  const relPath = toRelativeUnderScanRoot(root, file) ?? file;
  const rel = internString(relPath.replaceAll("\\", "/"));
  const trimmed = snippet.trim().slice(0, 200);
  if (isAllowlistedMatch(rule, { path: relPath, line: snippet, snippet: trimmed }))
    return null;
  if (isClassicalPkInventoryRule(rule.id) && !hasClassicalPkCryptoUsage(trimmed)) return null;
  const ruleId = internString(rule.id);
  const fp = findingFingerprint({
    rule_id: ruleId,
    source: "code",
    location: { path: rel, line },
    match,
  });
  const severity =
    rule.post_quantum === "ok" && rule.severity === "info" ? "info" : rule.severity;
  return openFinding({
    id: findingId(fp),
    source: "code",
    rule_id: ruleId,
    algorithm: internString(match.slice(0, 80)),
    role: internString(rule.category),
    location: { path: rel, line, snippet: snippet.trim().slice(0, 200) },
    post_quantum_impact: rule.post_quantum,
    nist_status: rule.nist_status,
    policy_violations: rule.policy_violations ?? [],
    recommended: rule.recommend,
    priority: rule.priority,
    severity,
    fingerprint: fp,
  });
}

function rgArgs(chunk: PatternEntry[], codeFiles: string[]): string[] {
  const args = ["--json", "--line-number", "--no-heading", "--color", "never", "--max-filesize", `${2}M`];
  for (const { pattern } of chunk) {
    args.push("-e", pattern);
  }
  args.push("--");
  args.push(...codeFiles);
  return args;
}

function resolveRgFile(absRoot: string, filePath: string): string | null {
  const abs = filePath.startsWith("/") || /^[A-Za-z]:[\\/]/.test(filePath)
    ? resolve(filePath)
    : resolve(absRoot, filePath);
  return isWithinScanRoot(absRoot, abs) ? abs : null;
}

function reportRgPath(absRoot: string, filePath: string, onPath?: ScanPathProgress): void {
  if (!onPath) return;
  const abs = resolveRgFile(absRoot, filePath);
  if (!abs) return;
  const rel = toRelativeUnderScanRoot(absRoot, abs);
  if (rel) onPath(rel);
}

function processRgJsonLine(
  line: string,
  absRoot: string,
  chunk: PatternEntry[],
  opts: {
    findings: CbomFinding[];
    seenLoc: Set<string>;
    seenFiles: Set<string>;
    onPath?: ScanPathProgress;
  },
): void {
  if (!line.trim()) return;
  let row: {
    type?: string;
    data?: { path?: { text?: string }; line_number?: number; lines?: { text?: string } };
  };
  try {
    row = JSON.parse(line) as typeof row;
  } catch {
    return;
  }
  const fileRaw = row.data?.path?.text;
  if (!fileRaw || row.type !== "match") return;
  const fileAbs = resolveRgFile(absRoot, fileRaw);
  if (!fileAbs) return;
  if (!opts.seenFiles.has(fileAbs)) {
    opts.seenFiles.add(fileAbs);
    reportRgPath(absRoot, fileAbs, opts.onPath);
  }
  const ln = row.data?.line_number ?? 0;
  const text = row.data?.lines?.text ?? "";
  const matchedRules = rulesMatchingLine(text, chunk);
  for (const rule of matchedRules) {
    const locKey = `${rule.id}\0${fileAbs}\0${ln}`;
    if (opts.seenLoc.has(locKey)) continue;
    opts.seenLoc.add(locKey);
    const finding = buildFinding(rule, absRoot, fileAbs, ln, text, text.trim());
    if (finding) opts.findings.push(finding);
  }
}

async function runRipgrepChunk(
  absRoot: string,
  chunk: PatternEntry[],
  codeFiles: string[],
  opts: { onPath?: ScanPathProgress },
  sink: { findings: CbomFinding[]; seenLoc: Set<string>; seenFiles: Set<string> },
): Promise<void> {
  if (!codeFiles.length) return;
  const args = rgArgs(chunk, codeFiles);
  const exe = ripgrepExecutable();

  await new Promise<void>((resolve, reject) => {
    const child = spawn(exe, args, { stdio: ["ignore", "pipe", "pipe"] });
    let buffer = "";
    let stderr = "";

    child.stdout.on("data", (data: Buffer | string) => {
      buffer += typeof data === "string" ? data : data.toString("utf8");
      let nl = buffer.indexOf("\n");
      while (nl >= 0) {
        const line = buffer.slice(0, nl);
        buffer = buffer.slice(nl + 1);
        processRgJsonLine(line, absRoot, chunk, { ...sink, onPath: opts.onPath });
        nl = buffer.indexOf("\n");
      }
    });

    child.stderr.on("data", (data: Buffer | string) => {
      stderr += typeof data === "string" ? data : data.toString("utf8");
    });

    child.on("error", (err) => {
      if ("code" in err && err.code === "ENOENT") {
        reject(
          new Error(
            "ripgrep not found: install @yangyangxresearch/yang-pqc dependencies or put rg on PATH",
          ),
        );
        return;
      }
      reject(err);
    });

    child.on("close", (code) => {
      if (buffer.trim()) {
        processRgJsonLine(buffer, absRoot, chunk, { ...sink, onPath: opts.onPath });
      }
      if (code === 0 || code === 1) resolve();
      else reject(new Error(stderr.trim() || `ripgrep exited ${code}`));
    });
  });
}

/** Multi-pattern ripgrep on a pre-built code file list (no directory re-walk). */
export async function scanWithRipgrep(
  root: string,
  rules: PolicyRule[],
  codeFiles: string[],
  opts: { includeLockfiles?: boolean; onPath?: ScanPathProgress },
): Promise<CbomFinding[]> {
  const absRoot = resolve(root);
  codeFiles = codeFiles.filter((p) => isWithinScanRoot(absRoot, p));
  if (!codeFiles.length) return [];

  const { entries } = buildPatternIndex(rules);
  const findings: CbomFinding[] = [];
  const seenLoc = new Set<string>();
  const seenFiles = new Set<string>();
  const sink = { findings, seenLoc, seenFiles };

  const patternBatches = Math.ceil(entries.length / PATTERNS_PER_RG) || 1;
  const exe = ripgrepExecutable();

  for (let off = 0; off < entries.length; off += PATTERNS_PER_RG) {
    const chunk = entries.slice(off, off + PATTERNS_PER_RG);
    const pBatch = Math.floor(off / PATTERNS_PER_RG) + 1;
    const fileChunks = chunkCodeFilesForRipgrep(exe, chunk, codeFiles);
    const fileBatches = fileChunks.length || 1;
    for (let fBatch = 0; fBatch < fileChunks.length; fBatch++) {
      const fileChunk = fileChunks[fBatch]!;
      if (opts.onPath && (patternBatches > 1 || fileBatches > 1)) {
        opts.onPath(
          `${absRoot.replaceAll("\\", "/")} [rg patterns ${pBatch}/${patternBatches}, files ${fBatch + 1}/${fileBatches}]`,
        );
      }
      await runRipgrepChunk(absRoot, chunk, fileChunk, opts, sink);
    }
  }
  return findings;
}