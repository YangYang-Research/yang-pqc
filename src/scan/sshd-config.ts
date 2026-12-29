import { basename, relative } from "node:path";
import type { CbomFinding, PolicyRule } from "../types.js";
import { buildPatternIndex, rulesMatchingLine } from "./pattern-index.js";
import { internString } from "./intern.js";
import { openFinding } from "../finding.js";
import { findingFingerprint, findingId } from "../fingerprint.js";
import type { ScanInventory } from "./inventory.js";
import type { ScanFileStore } from "./file-store.js";
import type { ScanPathProgress } from "./progress.js";

const SSH_DAEMON_NAMES = new Set(["sshd_config", "ssh_config"]);

export function isSshDaemonConfigPath(filePath: string): boolean {
  return SSH_DAEMON_NAMES.has(basename(filePath).toLowerCase());
}

function sshConfigRules(rules: PolicyRule[]): PolicyRule[] {
  return rules.filter(
    (r) => r.category === "ssh" || r.id.includes("ssh") || r.id.includes("kex") || r.id.includes("openssh"),
  );
}

export function findingsFromSshdConfigText(
  relPath: string,
  text: string,
  rules: PolicyRule[],
): CbomFinding[] {
  const sshRules = sshConfigRules(rules);
  const { entries } = buildPatternIndex(sshRules);
  const findings: CbomFinding[] = [];
  const seen = new Set<string>();
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]!.trim();
    if (!raw || raw.startsWith("#")) continue;
    const matchDir = /^(KexAlgorithms|Ciphers|MACs|HostKeyAlgorithms|PubkeyAcceptedAlgorithms)\s+(.+)$/i.exec(
      raw,
    );
    if (!matchDir) continue;
    const directive = matchDir[1]!;
    const value = matchDir[2]!.replace(/#.*$/, "").trim();
    const algs = value.split(",").map((s) => s.trim()).filter(Boolean);
    for (const alg of algs) {
      const synthetic = `${directive} ${alg}`;
      for (const rule of rulesMatchingLine(synthetic, entries)) {
        const key = `${relPath}\0${i + 1}\0${rule.id}\0${alg}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const path = internString(relPath);
        const ruleId = internString(rule.id);
        const fp = findingFingerprint({
          rule_id: ruleId,
          source: "config",
          location: { path, line: i + 1 },
          match: alg,
        });
        findings.push(
          openFinding({
            id: findingId(fp),
            source: "config",
            rule_id: ruleId,
            algorithm: internString(alg.slice(0, 80)),
            role: internString("ssh"),
            location: { path, line: i + 1, snippet: raw.slice(0, 200) },
            post_quantum_impact: rule.post_quantum,
            nist_status: rule.nist_status,
            policy_violations: rule.policy_violations ?? [],
            recommended: rule.recommend,
            priority: rule.priority,
            severity: rule.severity,
            notes: "OpenSSH daemon config",
            fingerprint: fp,
          }),
        );
      }
    }
  }
  return findings;
}

export async function scanSshDaemonConfigs(
  inventory: ScanInventory,
  rules: PolicyRule[],
  store: ScanFileStore,
  onPath?: ScanPathProgress,
): Promise<CbomFinding[]> {
  const absRoot = inventory.scanRoot;
  const paths = [
    ...inventory.configPaths,
    ...inventory.codePaths,
  ].filter(isSshDaemonConfigPath);
  const unique = [...new Set(paths)];
  const out: CbomFinding[] = [];
  for (const file of unique) {
    const rel = relative(absRoot, file).replaceAll("\\", "/");
    onPath?.(rel);
    const read = store.getText(file);
    if (!read.ok) continue;
    out.push(...findingsFromSshdConfigText(rel, read.text, rules));
  }
  return out;
}