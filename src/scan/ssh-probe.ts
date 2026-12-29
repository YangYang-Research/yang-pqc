import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { CbomFinding, PolicyRule } from "../types.js";
import { buildPatternIndex, rulesMatchingLine } from "./pattern-index.js";
import { internString } from "./intern.js";
import { openFinding } from "../finding.js";
import { findingFingerprint, findingId } from "../fingerprint.js";
import { fetchServerKexAlgorithmsWire } from "./ssh-wire.js";

const execFileAsync = promisify(execFile);

export interface ParsedSshTarget {
  host: string;
  port: number;
  display: string;
}

export function parseSshScanUrl(input: string): ParsedSshTarget {
  const trimmed = input.trim();
  const href = trimmed.startsWith("ssh://") ? trimmed : `ssh://${trimmed}`;
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    throw new Error(`Invalid SSH URL: ${input}`);
  }
  if (u.protocol !== "ssh:") throw new Error(`URL must be ssh://: ${input}`);
  const host = u.hostname;
  if (!host) throw new Error(`SSH URL missing host: ${input}`);
  const port = u.port ? Number(u.port) : 22;
  if (!Number.isFinite(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid port: ${input}`);
  }
  const display = port === 22 ? `ssh://${host}` : `ssh://${host}:${port}`;
  return { host, port, display };
}

function sshKexRules(rules: PolicyRule[]): PolicyRule[] {
  return rules.filter((r) => r.category === "ssh" || r.id.includes("ssh") || r.id.includes("kex"));
}

async function listServerKexAlgorithmsSshG(host: string, port: number): Promise<string[]> {
  const { stdout } = await execFileAsync(
    "ssh",
    [
      "-G",
      "-p",
      String(port),
      "-o",
      "BatchMode=yes",
      "-o",
      "StrictHostKeyChecking=no",
      "-o",
      "ConnectTimeout=5",
      host,
    ],
    { timeout: 10_000, maxBuffer: 512 * 1024 },
  );
  const offered: string[] = [];
  for (const line of stdout.split(/\r?\n/)) {
    const m = /^kexalgorithms\s+(.+)$/i.exec(line.trim());
    if (m?.[1]) offered.push(...m[1]!.split(",").map((s) => s.trim()).filter(Boolean));
  }
  return offered;
}

async function listServerKexAlgorithms(
  host: string,
  port: number,
): Promise<{ algorithms: string[]; method: "kexinit" | "ssh-g" }> {
  try {
    const algorithms = await fetchServerKexAlgorithmsWire(host, port);
    if (algorithms.length > 0) return { algorithms, method: "kexinit" };
  } catch {
    /* fallback */
  }
  const algorithms = await listServerKexAlgorithmsSshG(host, port);
  return { algorithms, method: "ssh-g" };
}

function pushSshKexFindings(
  target: ParsedSshTarget,
  kex: string[],
  method: "kexinit" | "ssh-g",
  sshRules: PolicyRule[],
  entries: ReturnType<typeof buildPatternIndex>["entries"],
  findings: CbomFinding[],
  seen: Set<string>,
): void {
  const methodNote = method === "kexinit" ? "SSH KEXINIT wire" : "SSH KEX probe (ssh -G fallback)";
  for (const alg of kex) {
    const synthetic = `KexAlgorithms ${alg}`;
    for (const rule of rulesMatchingLine(synthetic, entries)) {
      const key = `${target.display}\0${rule.id}\0${alg}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const path = internString(target.display);
      const ruleId = internString(rule.id);
      const fp = findingFingerprint({
        rule_id: ruleId,
        source: "cert",
        location: { path, line: null },
        match: alg,
      });
      findings.push(
        openFinding({
          id: findingId(fp),
          source: "cert",
          rule_id: ruleId,
          algorithm: internString(alg.slice(0, 80)),
          role: internString("ssh"),
          location: { path, line: null, snippet: synthetic },
          post_quantum_impact: rule.post_quantum,
          nist_status: rule.nist_status,
          policy_violations: rule.policy_violations ?? [],
          recommended: rule.recommend,
          priority: rule.priority,
          severity: rule.severity,
          notes: methodNote,
          fingerprint: fp,
        }),
      );
    }
  }
}

export async function scanSshUrls(urls: string[], rules: PolicyRule[]): Promise<CbomFinding[]> {
  const unique = [...new Set(urls.map((u) => u.trim()).filter(Boolean))];
  const sshRules = sshKexRules(rules);
  const { entries } = buildPatternIndex(sshRules);
  const findings: CbomFinding[] = [];
  const seen = new Set<string>();

  for (const raw of unique) {
    let target: ParsedSshTarget;
    try {
      target = parseSshScanUrl(raw);
    } catch (err) {
      continue;
    }
    let kex: string[];
    let method: "kexinit" | "ssh-g";
    try {
      ({ algorithms: kex, method } = await listServerKexAlgorithms(target.host, target.port));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const path = internString(target.display);
      const ruleId = internString("ssh-probe-inconclusive");
      const fp = findingFingerprint({
        rule_id: ruleId,
        source: "cert",
        location: { path, line: null },
        match: msg,
      });
      findings.push(
        openFinding({
          id: findingId(fp),
          source: "cert",
          rule_id: ruleId,
          role: internString("ssh"),
          location: { path, line: null, snippet: msg.slice(0, 200) },
          post_quantum_impact: "classical_weak",
          nist_status: "transition",
          policy_violations: [],
          recommended: ["Ensure ssh client in PATH", "Check host reachability"],
          priority: "P2",
          severity: "medium",
          notes: `SSH inconclusive: ${msg}`,
          fingerprint: fp,
        }),
      );
      continue;
    }

    pushSshKexFindings(target, kex, method, sshRules, entries, findings, seen);
  }
  return findings;
}