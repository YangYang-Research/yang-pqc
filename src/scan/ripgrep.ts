import { spawnSync } from "node:child_process";
import { relative, resolve } from "node:path";
import type { PolicyRule } from "../types.js";
import { findingFingerprint, findingId } from "../fingerprint.js";
import type { CbomFinding } from "../types.js";
import { DEFAULT_EXCLUDE_GLOBS } from "./excludes.js";
import { ripgrepExecutable } from "./rg-path.js";
import { buildPatternIndex, rulesMatchingLine, type PatternEntry } from "./pattern-index.js";
import { internString } from "./intern.js";

const PATTERNS_PER_RG = 96;

function buildFinding(
  rule: PolicyRule,
  root: string,
  file: string,
  line: number,
  snippet: string,
  match: string,
): CbomFinding {
  const rel = internString(relative(root, file).replaceAll("\\", "/"));
  const ruleId = internString(rule.id);
  const fp = findingFingerprint({
    rule_id: ruleId,
    source: "code",
    location: { path: rel, line },
    match,
  });
  const severity =
    rule.post_quantum === "ok" && rule.severity === "info" ? "info" : rule.severity;
  return {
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
  };
}

function runRipgrepChunk(
  absRoot: string,
  chunk: PatternEntry[],
  opts: { includeLockfiles?: boolean },
): string {
  const args = ["--json", "--line-number", "--no-heading", "--color", "never", "--max-filesize", `${2}M`];
  for (const { pattern } of chunk) {
    args.push("-e", pattern);
  }
  args.push(...DEFAULT_EXCLUDE_GLOBS.flatMap((g) => ["--glob", `!${g}`]));
  if (!opts.includeLockfiles) {
    args.push("--glob", "!**/package-lock.json", "--glob", "!**/pnpm-lock.yaml", "--glob", "!**/yarn.lock");
  }
  args.push(absRoot);

  const result = spawnSync(ripgrepExecutable(), args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (result.status === 1) return "";
  if (result.status !== 0 && result.status !== 1) {
    if (result.error && "code" in result.error && result.error.code === "ENOENT") {
      throw new Error(
        "ripgrep not found: install @yangyangxresearch/yang-pqc dependencies or put rg on PATH",
      );
    }
    return "";
  }
  return result.stdout;
}

export function scanWithRipgrep(
  root: string,
  rules: PolicyRule[],
  opts: { includeLockfiles?: boolean },
): CbomFinding[] {
  const absRoot = resolve(root);
  const { entries } = buildPatternIndex(rules);
  const findings: CbomFinding[] = [];
  const seenLoc = new Set<string>();

  for (let off = 0; off < entries.length; off += PATTERNS_PER_RG) {
    const chunk = entries.slice(off, off + PATTERNS_PER_RG);
    const stdout = runRipgrepChunk(absRoot, chunk, opts);
    if (!stdout) continue;

    for (const line of stdout.split("\n")) {
      if (!line.trim()) continue;
      let row: {
        type?: string;
        data?: { path?: { text?: string }; line_number?: number; lines?: { text?: string } };
      };
      try {
        row = JSON.parse(line) as typeof row;
      } catch {
        continue;
      }
      if (row.type !== "match" || !row.data?.path?.text) continue;
      const file = row.data.path.text;
      const ln = row.data.line_number ?? 0;
      const text = row.data.lines?.text ?? "";
      const matchedRules = rulesMatchingLine(text, chunk);
      for (const rule of matchedRules) {
        const locKey = `${rule.id}\0${file}\0${ln}`;
        if (seenLoc.has(locKey)) continue;
        seenLoc.add(locKey);
        findings.push(buildFinding(rule, absRoot, file, ln, text, text.trim()));
      }
    }
  }
  return findings;
}