import { readFileSync } from "node:fs";
import type { CbomFinding, PolicyRule } from "../types.js";
import { buildPatternIndex, rulesMatchingLine } from "./pattern-index.js";
import { internString } from "./intern.js";
import { openFinding } from "../finding.js";
import { findingFingerprint, findingId } from "../fingerprint.js";

function tlsPolicyRules(all: PolicyRule[]): PolicyRule[] {
  return all.filter((r) => r.category === "tls" && !(r.post_quantum === "ok" && r.severity === "info"));
}

function lineFromLog(filePath: string, lineNo: number, text: string): { line: number; text: string; snippet: string } {
  return { line: lineNo, text, snippet: text.slice(0, 200) };
}

/** Parse OpenSSL / BoringSSL text logs for negotiated TLS material. */
export function findingsFromTlsLogFile(filePath: string, rules: PolicyRule[]): CbomFinding[] {
  const raw = readFileSync(filePath, "utf8");
  const tlsRules = tlsPolicyRules(rules);
  const { entries } = buildPatternIndex(tlsRules);
  const synthetic: { line: number; text: string; snippet: string }[] = [];
  const lines = raw.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const curve = /ssl_curve\s*[=:]\s*"?([^"\s;]+)"?/i.exec(line)?.[1];
    const cipher = /Cipher\s*:\s*(\S+)/i.exec(line)?.[1];
    const protocol = /Protocol\s*:\s*(\S+)/i.exec(line)?.[1];
    if (curve) synthetic.push(lineFromLog(filePath, i + 1, curve));
    if (cipher) {
      synthetic.push(lineFromLog(filePath, i + 1, cipher));
      synthetic.push(lineFromLog(filePath, i + 1, cipher.replaceAll("_", "-")));
    }
    if (protocol) synthetic.push(lineFromLog(filePath, i + 1, protocol));
  }
  const out: CbomFinding[] = [];
  const seen = new Set<string>();
  for (const row of synthetic) {
    for (const rule of rulesMatchingLine(row.text, entries)) {
      const key = `${rule.id}\0${row.line}\0${row.text}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const path = internString(filePath);
      const ruleId = internString(rule.id);
      const fp = findingFingerprint({
        rule_id: ruleId,
        source: "cert",
        location: { path, line: row.line },
        match: row.text,
      });
      out.push(
        openFinding({
          id: findingId(fp),
          source: "cert",
          rule_id: ruleId,
          algorithm: internString(row.text.slice(0, 80)),
          role: internString("tls"),
          location: { path, line: row.line, snippet: row.snippet },
          post_quantum_impact: rule.post_quantum,
          nist_status: rule.nist_status,
          policy_violations: rule.policy_violations ?? [],
          recommended: rule.recommend,
          priority: rule.priority,
          severity: rule.severity,
          notes: "TLS session log",
          fingerprint: fp,
        }),
      );
    }
  }
  return out;
}