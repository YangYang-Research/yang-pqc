import { readFileSync, readdirSync, existsSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { loadPolicyPack } from "../policy/load.js";
import type { CbomFinding } from "../types.js";
import { findingFingerprint, findingId } from "../fingerprint.js";

const CONFIG_NAMES = ["wrangler.toml", "docker-compose.yml", "docker-compose.yaml", "openssl.cnf"];

function walkConfigs(dir: string, depth: number, out: string[]): void {
  if (depth > 6) return;
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    if (name === "node_modules" || name === ".git") continue;
    const p = join(dir, name);
    let st;
    try {
      st = statSync(p);
    } catch {
      continue;
    }
    if (st.isFile() && (CONFIG_NAMES.includes(name) || name.endsWith(".nginx") || name.endsWith("nginx.conf"))) {
      out.push(p);
    }
    if (st.isDirectory()) walkConfigs(p, depth + 1, out);
  }
}

export function scanConfigFiles(root: string, packId: string): CbomFinding[] {
  const { rules } = loadPolicyPack(packId);
  const files: string[] = [];
  walkConfigs(root, 0, files);
  const findings: CbomFinding[] = [];
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const rel = relative(root, file).replaceAll("\\", "/");
    for (const rule of rules) {
      if (rule.quantum === "ok") continue;
      for (const pattern of rule.patterns) {
        const re = new RegExp(pattern, "gi");
        let m: RegExpExecArray | null;
        while ((m = re.exec(text)) !== null) {
          const line = text.slice(0, m.index).split("\n").length;
          const fp = findingFingerprint({
            rule_id: rule.id,
            source: "config",
            location: { path: rel, line },
            match: m[0],
          });
          findings.push({
            id: findingId(fp),
            source: "config",
            rule_id: rule.id,
            algorithm: m[0],
            role: rule.category,
            location: { path: rel, line, snippet: m[0] },
            quantum_impact: rule.quantum,
            nist_status: rule.nist_status,
            policy_violations: rule.policy_violations ?? [],
            recommended: rule.recommend,
            priority: rule.priority,
            severity: rule.severity,
            fingerprint: fp,
          });
        }
      }
    }
  }
  return findings;
}