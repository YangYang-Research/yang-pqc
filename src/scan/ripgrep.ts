import { spawnSync } from "node:child_process";
import { relative, resolve } from "node:path";
import type { PolicyRule } from "../types.js";
import { findingFingerprint, findingId } from "../fingerprint.js";
import type { CbomFinding } from "../types.js";
import { DEFAULT_EXCLUDE_GLOBS } from "./excludes.js";

function buildFinding(
  rule: PolicyRule,
  root: string,
  file: string,
  line: number,
  snippet: string,
  match: string,
): CbomFinding {
  const rel = relative(root, file).replaceAll("\\", "/");
  const fp = findingFingerprint({
    rule_id: rule.id,
    source: "code",
    location: { path: rel, line },
    match,
  });
  const severity =
    rule.severity === "info" || rule.quantum === "ok" ? "info" : rule.severity;
  return {
    id: findingId(fp),
    source: "code",
    rule_id: rule.id,
    algorithm: match.slice(0, 80),
    role: rule.category,
    location: { path: rel, line, snippet: snippet.trim().slice(0, 200) },
    quantum_impact: rule.quantum,
    nist_status: rule.nist_status,
    policy_violations: rule.policy_violations ?? [],
    recommended: rule.recommend,
    priority: rule.priority,
    severity,
    fingerprint: fp,
  };
}

export function scanWithRipgrep(
  root: string,
  rules: PolicyRule[],
  opts: { includeLockfiles?: boolean; extraExcludes?: string[] },
): CbomFinding[] {
  const absRoot = resolve(root);
  const findings: CbomFinding[] = [];
  const seen = new Set<string>();

  for (const rule of rules) {
    if (rule.quantum === "ok" && rule.severity === "info") {
      // still report info-level ok markers optionally — skip for noise
      continue;
    }
    for (const pattern of rule.patterns) {
      const args = [
        "--json",
        "--line-number",
        "--no-heading",
        "--color",
        "never",
        "-e",
        pattern,
        ...DEFAULT_EXCLUDE_GLOBS.flatMap((g) => ["--glob", `!${g}`]),
      ];
      if (!opts.includeLockfiles) {
        args.push("--glob", "!**/package-lock.json");
        args.push("--glob", "!**/pnpm-lock.yaml");
        args.push("--glob", "!**/yarn.lock");
      }
      for (const g of opts.extraExcludes ?? []) {
        args.push("--glob", `!${g}`);
      }
      args.push(absRoot);

      const result = spawnSync("rg", args, { encoding: "utf8", maxBuffer: 32 * 1024 * 1024 });
      if (result.status === 1) continue; // no matches
      if (result.status !== 0 && result.status !== 1) {
        if (result.error && "code" in result.error && result.error.code === "ENOENT") {
          throw new Error("ripgrep (rg) not found on PATH");
        }
        continue;
      }
      for (const line of result.stdout.split("\n")) {
        if (!line.trim()) continue;
        let row: { type?: string; data?: { path?: { text?: string }; line_number?: number; lines?: { text?: string } } };
        try {
          row = JSON.parse(line) as typeof row;
        } catch {
          continue;
        }
        if (row.type !== "match" || !row.data?.path?.text) continue;
        const file = row.data.path.text;
        const ln = row.data.line_number ?? 0;
        const text = row.data.lines?.text ?? "";
        const key = `${rule.id}\0${file}\0${ln}\0${text}`;
        if (seen.has(key)) continue;
        seen.add(key);
        findings.push(buildFinding(rule, absRoot, file, ln, text, text.trim()));
      }
    }
  }
  return findings;
}