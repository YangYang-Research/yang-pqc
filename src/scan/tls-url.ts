import { connect } from "node:tls";
import type { CbomFinding, PolicyRule } from "../types.js";
import { openFinding } from "../finding.js";
import { findingFingerprint, findingId } from "../fingerprint.js";
import { buildPatternIndex, rulesMatchingLine } from "./pattern-index.js";
import { internString } from "./intern.js";
import { parseTlsScanUrl, type ParsedTlsTarget } from "./tls-target.js";
import { probeImapStartTls, probePostgresStartTls, probeSmtpStartTls } from "./starttls.js";
import { readTlsProbeFromSocket, TLS_PROBE_TIMEOUT_MS } from "./tls-socket.js";
import { classicalCertRuleIdForKey } from "./cert-rule-route.js";
import { buildKeyProfile } from "./key-profile.js";
import { formatLiveTlsCertSnippet } from "./cert-snippet.js";
import { isReservedTlsDocumentationHost } from "./tls-probe-host.js";

export type { ParsedTlsTarget } from "./tls-target.js";
export { parseTlsScanUrl } from "./tls-target.js";

export interface TlsProbeResult {
  protocol: string;
  cipher: string;
  certSubject: string;
  certKeyType: string;
  certBits?: number;
  certNamedCurve?: string;
}

export async function probeTlsEndpoint(target: ParsedTlsTarget): Promise<TlsProbeResult> {
  if (target.mode === "starttls-smtp") {
    return probeSmtpStartTls(target.host, target.port);
  }
  if (target.mode === "starttls-imap") {
    return probeImapStartTls(target.host, target.port);
  }
  if (target.mode === "starttls-postgres") {
    return probePostgresStartTls(target.host, target.port);
  }
  return new Promise((resolve, reject) => {
    const socket = connect({
      host: target.host,
      port: target.port,
      servername: target.sni,
      rejectUnauthorized: false,
      ALPNProtocols: ["h2", "http/1.1"],
    });
    const timer = setTimeout(() => {
      socket.destroy();
      reject(new Error(`TLS probe timed out (${target.display})`));
    }, TLS_PROBE_TIMEOUT_MS);
    const fail = (err: Error) => {
      clearTimeout(timer);
      reject(err);
    };
    socket.once("error", (err) => fail(err instanceof Error ? err : new Error(String(err))));
    socket.once("secureConnect", () => {
      clearTimeout(timer);
      try {
        resolve(readTlsProbeFromSocket(socket));
        socket.end();
      } catch (err) {
        socket.destroy();
        fail(err instanceof Error ? err : new Error(String(err)));
      }
    });
  });
}

function tlsPolicyRules(all: PolicyRule[]): PolicyRule[] {
  return all.filter((r) => r.category === "tls" && !(r.post_quantum === "ok" && r.severity === "info"));
}

function findingFromRule(
  rule: PolicyRule,
  display: string,
  line: number,
  match: string,
  snippet: string,
  algorithm: string,
): CbomFinding {
  const path = internString(display);
  const ruleId = internString(rule.id);
  const fp = findingFingerprint({
    rule_id: ruleId,
    source: "cert",
    location: { path, line },
    match,
  });
  return openFinding({
    id: findingId(fp),
    source: "cert",
    rule_id: ruleId,
    algorithm: internString(algorithm.slice(0, 80)),
    role: internString("tls"),
    location: { path, line, snippet: snippet.slice(0, 200) },
    post_quantum_impact: rule.post_quantum,
    nist_status: rule.nist_status,
    policy_violations: rule.policy_violations ?? [],
    recommended: rule.recommend,
    priority: rule.priority,
    severity: rule.severity,
    notes: "live TLS probe",
    fingerprint: fp,
  });
}

export function findingsFromTlsProbe(
  display: string,
  probe: TlsProbeResult,
  rules: PolicyRule[],
  opts?: { host?: string },
): CbomFinding[] {
  if (opts?.host && isReservedTlsDocumentationHost(opts.host)) return [];
  const tlsRules = tlsPolicyRules(rules);
  const { entries } = buildPatternIndex(tlsRules);
  const cipherHyphen = probe.cipher.replaceAll("_", "-");
  const synthetic = [
    { line: 1, text: probe.protocol, snippet: `protocol: ${probe.protocol}` },
    { line: 1, text: `protocol: "${probe.protocol}"`, snippet: `protocol: ${probe.protocol}` },
    { line: 2, text: probe.cipher, snippet: `cipher: ${probe.cipher}` },
    { line: 2, text: cipherHyphen, snippet: `cipher: ${probe.cipher}` },
    { line: 2, text: `cipher: "${probe.cipher}"`, snippet: `cipher: ${probe.cipher}` },
  ];
  const out: CbomFinding[] = [];
  const seen = new Set<string>();
  for (const row of synthetic) {
    if (!row.text) continue;
    for (const rule of rulesMatchingLine(row.text, entries)) {
      const key = `${rule.id}\0${row.line}`;
      if (seen.has(key)) continue;
      seen.add(key);
      let match = row.text.slice(0, 80);
      for (const p of rule.patterns) {
        const re = new RegExp(p, "i");
        const m = re.exec(row.text);
        if (m?.[0]) {
          match = m[0];
          break;
        }
      }
      out.push(findingFromRule(rule, display, row.line, match, row.snippet, match));
    }
  }
  const certRuleId = classicalCertRuleIdForKey(
    probe.certKeyType,
    probe.certBits,
    probe.certNamedCurve,
  );
  if (certRuleId) {
    const rule = rules.find((r) => r.id === certRuleId);
    const profile = buildKeyProfile({
      keyType: probe.certKeyType,
      bits: probe.certBits,
      namedCurve: probe.certNamedCurve,
    });
    const alg = profile.label;
    if (rule && !seen.has(`${rule.id}\0cert`)) {
      seen.add(`${rule.id}\0cert`);
      const path = internString(display);
      const ruleId = internString(rule.id);
      const fp = findingFingerprint({
        rule_id: ruleId,
        source: "cert",
        location: { path, line: null },
        match: alg,
      });
      out.push(
        openFinding({
          id: findingId(fp),
          source: "cert",
          rule_id: ruleId,
          algorithm: internString(alg),
          role: internString("tls"),
          location: {
            path,
            line: null,
            snippet: formatLiveTlsCertSnippet(probe.certSubject, alg).slice(0, 200),
          },
          post_quantum_impact: rule.post_quantum,
          nist_status: rule.nist_status,
          policy_violations: rule.policy_violations ?? [],
          recommended: rule.recommend,
          priority: rule.priority,
          severity: rule.severity,
          notes: "live TLS probe (negotiated)",
          fingerprint: fp,
        }),
      );
    }
  }
  const hybridRe = /MLKEM|KYBER|X25519MLKEM|P256MLKEM|TLS_CHACHA20_POLY1305_SHA256.*MLKEM/i;
  if (hybridRe.test(probe.cipher)) {
    const path = internString(display);
    const ruleId = internString("tls-hybrid-observed");
    const fp = findingFingerprint({
      rule_id: ruleId,
      source: "cert",
      location: { path, line: null },
      match: probe.cipher,
    });
    out.push(
      openFinding({
        id: findingId(fp),
        source: "cert",
        rule_id: ruleId,
        algorithm: internString(probe.cipher.slice(0, 80)),
        role: internString("tls"),
        location: { path, line: null, snippet: `cipher: ${probe.cipher}` },
        post_quantum_impact: "ok",
        nist_status: "allowed",
        policy_violations: ["rfc10024.hybrid_observed"],
        recommended: ["Track hybrid TLS rollout"],
        priority: "P3",
        severity: "low",
        notes: "PQC/hybrid TLS cipher negotiated",
        fingerprint: fp,
      }),
    );
  }
  return out;
}

export type TlsProbeStatus = "ok" | "inconclusive";

export interface TlsProbeRow {
  display: string;
  status: TlsProbeStatus;
  probe?: TlsProbeResult;
  error?: string;
}

function inconclusiveTlsFinding(display: string, message: string): CbomFinding {
  const path = internString(display);
  const ruleId = internString("tls-probe-inconclusive");
  const fp = findingFingerprint({
    rule_id: ruleId,
    source: "cert",
    location: { path, line: null },
    match: message,
  });
  return openFinding({
    id: findingId(fp),
    source: "cert",
    rule_id: ruleId,
    role: internString("tls"),
    location: { path, line: null, snippet: message.slice(0, 200) },
    post_quantum_impact: "classical_weak",
    nist_status: "transition",
    policy_violations: [],
    recommended: ["Retry TLS probe", "Check firewall and SNI"],
    priority: "P2",
    severity: "medium",
    notes: `TLS inconclusive: ${message}`,
    fingerprint: fp,
  });
}

export async function probeTlsUrls(urls: string[]): Promise<TlsProbeRow[]> {
  const unique = [...new Set(urls.map((u) => u.trim()).filter(Boolean))];
  const rows: TlsProbeRow[] = [];
  for (const raw of unique) {
    let target: ParsedTlsTarget;
    try {
      target = parseTlsScanUrl(raw);
      if (isReservedTlsDocumentationHost(target.host)) {
        continue;
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      rows.push({ display: raw, status: "inconclusive", error: msg });
      continue;
    }
    try {
      const probe = await probeTlsEndpoint(target);
      rows.push({ display: target.display, status: "ok", probe });
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      rows.push({ display: target.display, status: "inconclusive", error: msg });
    }
  }
  return rows;
}

export function tlsProbeSummary(rows: TlsProbeRow[]): string {
  return rows
    .map((r) =>
      r.status === "ok" && r.probe
        ? `${r.probe.protocol || "?"} ${r.probe.cipher || ""}`.trim()
        : `${r.display}: inconclusive`,
    )
    .join("; ");
}

export function findingsFromTlsProbes(rows: TlsProbeRow[], rules: PolicyRule[]): CbomFinding[] {
  const findings: CbomFinding[] = [];
  for (const row of rows) {
    if (row.status === "ok" && row.probe) {
      const host = (() => {
        try {
          return parseTlsScanUrl(row.display).host;
        } catch {
          return undefined;
        }
      })();
      findings.push(...findingsFromTlsProbe(row.display, row.probe, rules, { host }));
    } else {
      findings.push(inconclusiveTlsFinding(row.display, row.error ?? "TLS probe failed"));
    }
  }
  return findings;
}

export async function scanTlsUrls(urls: string[], rules: PolicyRule[]): Promise<CbomFinding[]> {
  const rows = await probeTlsUrls(urls);
  return findingsFromTlsProbes(rows, rules);
}