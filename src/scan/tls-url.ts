import { connect } from "node:tls";
import type { CbomFinding, PolicyRule } from "../types.js";
import { openFinding } from "../finding.js";
import { findingFingerprint, findingId } from "../fingerprint.js";
import { buildPatternIndex, rulesMatchingLine } from "./pattern-index.js";
import { internString } from "./intern.js";

const TLS_PROBE_TIMEOUT_MS = 20_000;

export interface ParsedTlsTarget {
  host: string;
  port: number;
  sni: string;
  /** Canonical location path for findings */
  display: string;
}

export function parseTlsScanUrl(input: string): ParsedTlsTarget {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Empty URL");
  const href = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    throw new Error(`Invalid URL: ${input}`);
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") {
    throw new Error(`URL must be http(s): ${input}`);
  }
  const host = u.hostname;
  if (!host) throw new Error(`URL missing host: ${input}`);
  const port = u.port ? Number(u.port) : u.protocol === "http:" ? 80 : 443;
  if (!Number.isFinite(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid port in URL: ${input}`);
  }
  const display = u.protocol === "https:" && !u.port
    ? `https://${host}${u.pathname === "/" ? "" : u.pathname}`
    : `${u.protocol}//${host}:${port}${u.pathname === "/" ? "" : u.pathname}`;
  return { host, port, sni: host, display };
}

export interface TlsProbeResult {
  protocol: string;
  cipher: string;
  certSubject: string;
  certKeyType: string;
  certBits?: number;
}

export function probeTlsEndpoint(target: ParsedTlsTarget): Promise<TlsProbeResult> {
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
        const cipherObj = socket.getCipher();
        const protocol = socket.getProtocol() ?? "";
        const cipher = cipherObj?.standardName || cipherObj?.name || "";
        const cert = socket.getPeerX509Certificate();
        socket.end();
        let certKeyType = "";
        let certBits: number | undefined;
        let certSubject = "";
        if (cert) {
          certSubject = cert.subject;
          certKeyType = cert.publicKey.asymmetricKeyType ?? "";
          certBits = cert.publicKey.asymmetricKeyDetails?.modulusLength;
        }
        resolve({ protocol, cipher, certSubject, certKeyType, certBits });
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
): CbomFinding[] {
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
  if (probe.certKeyType === "rsa" || probe.certKeyType === "ec") {
    const alg = `${probe.certKeyType}${probe.certBits ? `-${probe.certBits}` : ""}`;
    const rule = tlsRules.find((r) => r.id === "tls-x509-classical-key");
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
          location: { path, line: null, snippet: probe.certSubject.slice(0, 200) },
          post_quantum_impact: rule.post_quantum,
          nist_status: rule.nist_status,
          policy_violations: rule.policy_violations ?? [],
          recommended: rule.recommend,
          priority: rule.priority,
          severity: rule.severity,
          notes: "live TLS probe",
          fingerprint: fp,
        }),
      );
    }
  }
  return out;
}

export interface TlsProbeRow {
  display: string;
  probe: TlsProbeResult;
}

export async function probeTlsUrls(urls: string[]): Promise<TlsProbeRow[]> {
  const unique = [...new Set(urls.map((u) => u.trim()).filter(Boolean))];
  const rows: TlsProbeRow[] = [];
  for (const raw of unique) {
    const target = parseTlsScanUrl(raw);
    const probe = await probeTlsEndpoint(target);
    rows.push({ display: target.display, probe });
  }
  return rows;
}

export function tlsProbeSummary(rows: TlsProbeRow[]): string {
  return rows
    .map((r) => `${r.probe.protocol || "?"} ${r.probe.cipher || ""}`.trim())
    .join("; ");
}

export function findingsFromTlsProbes(rows: TlsProbeRow[], rules: PolicyRule[]): CbomFinding[] {
  const findings: CbomFinding[] = [];
  for (const row of rows) {
    findings.push(...findingsFromTlsProbe(row.display, row.probe, rules));
  }
  return findings;
}

export async function scanTlsUrls(urls: string[], rules: PolicyRule[]): Promise<CbomFinding[]> {
  const rows = await probeTlsUrls(urls);
  return findingsFromTlsProbes(rows, rules);
}