import type { CbomFinding, PolicyRule } from "../types.js";
import { buildPatternIndex, rulesMatchingLine } from "./pattern-index.js";
import { internString } from "./intern.js";
import { openFinding } from "../finding.js";
import { findingFingerprint, findingId } from "../fingerprint.js";

const FETCH_TIMEOUT_MS = 15_000;

export class JwksHttpError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`HTTP ${status}`);
    this.status = status;
    this.name = "JwksHttpError";
  }
}

/** No published JWKS at this URL — not a policy signal. */
export function isJwksAbsentHttpStatus(status: number): boolean {
  return status === 404 || status === 410;
}

async function fetchText(url: string): Promise<string> {
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: ac.signal, redirect: "follow" });
    if (!res.ok) throw new JwksHttpError(res.status);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

function jwksFetchFailed(err: unknown): boolean {
  return err instanceof JwksHttpError && isJwksAbsentHttpStatus(err.status);
}

export function normalizeJwksInput(input: string): string {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Empty JWKS URL");
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed.replace(/^\/*/, "")}`;
}

async function resolveJwksUrl(seed: string): Promise<{ jwksUrl: string; display: string }> {
  const base = normalizeJwksInput(seed);
  if (/\/jwks\.json/i.test(base) || /\/\.well-known\/jwks/i.test(base)) {
    return { jwksUrl: base, display: base };
  }
  const origin = new URL(base);
  const discovery = new URL("/.well-known/openid-configuration", origin).toString();
  try {
    const doc = JSON.parse(await fetchText(discovery)) as { jwks_uri?: string };
    if (doc.jwks_uri) return { jwksUrl: doc.jwks_uri, display: doc.jwks_uri };
  } catch {
    /* fallback */
  }
  const fallback = new URL("/.well-known/jwks.json", origin).toString();
  return { jwksUrl: fallback, display: fallback };
}

function jwtRules(rules: PolicyRule[]): PolicyRule[] {
  return rules.filter((r) => r.category === "jwt" || r.category === "asymmetric_sig");
}

export async function scanJwksUrls(urls: string[], rules: PolicyRule[]): Promise<CbomFinding[]> {
  const unique = [...new Set(urls.map((u) => u.trim()).filter(Boolean))];
  const jwtRuleList = jwtRules(rules);
  const { entries } = buildPatternIndex(jwtRuleList);
  const findings: CbomFinding[] = [];
  const seen = new Set<string>();

  for (const raw of unique) {
    let jwksUrl: string;
    let display: string;
    try {
      ({ jwksUrl, display } = await resolveJwksUrl(raw));
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      const path = internString(raw);
      const ruleId = internString("jwks-probe-inconclusive");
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
          role: internString("jwks"),
          location: { path, line: null, snippet: msg.slice(0, 200) },
          post_quantum_impact: "classical_weak",
          nist_status: "transition",
          policy_violations: [],
          recommended: ["Verify JWKS URL and TLS"],
          priority: "P2",
          severity: "medium",
          notes: `JWKS inconclusive: ${msg}`,
          fingerprint: fp,
        }),
      );
      continue;
    }

    let keys: { kty?: string; alg?: string; crv?: string }[] = [];
    try {
      const doc = JSON.parse(await fetchText(jwksUrl)) as { keys?: unknown[] };
      keys = (doc.keys ?? []).filter((k): k is { kty?: string; alg?: string; crv?: string } => !!k && typeof k === "object");
    } catch (err) {
      if (jwksFetchFailed(err)) continue;
      const msg = err instanceof Error ? err.message : String(err);
      const path = internString(display);
      const ruleId = internString("jwks-probe-inconclusive");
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
          role: internString("jwks"),
          location: { path, line: null, snippet: msg.slice(0, 200) },
          post_quantum_impact: "classical_weak",
          nist_status: "transition",
          policy_violations: [],
          recommended: ["Verify JWKS URL and TLS"],
          priority: "P2",
          severity: "medium",
          notes: `JWKS inconclusive: ${msg}`,
          fingerprint: fp,
        }),
      );
      continue;
    }

    for (const key of keys) {
      const parts = [key.kty, key.alg, key.crv].filter(Boolean).join(" ");
      if (!parts) continue;
      const synthetic = `alg: "${key.alg ?? ""}" kty: ${key.kty ?? ""} ${key.crv ?? ""}`;
      for (const rule of rulesMatchingLine(synthetic, entries)) {
        const idKey = `${display}\0${rule.id}\0${parts}`;
        if (seen.has(idKey)) continue;
        seen.add(idKey);
        const path = internString(display);
        const ruleId = internString(rule.id);
        const fp = findingFingerprint({
          rule_id: ruleId,
          source: "cert",
          location: { path, line: null },
          match: parts,
        });
        findings.push(
          openFinding({
            id: findingId(fp),
            source: "cert",
            rule_id: ruleId,
            algorithm: internString(parts.slice(0, 80)),
            role: internString("jwks"),
            location: { path, line: null, snippet: synthetic.slice(0, 200) },
            post_quantum_impact: rule.post_quantum,
            nist_status: rule.nist_status,
            policy_violations: rule.policy_violations ?? [],
            recommended: rule.recommend,
            priority: rule.priority,
            severity: rule.severity,
            notes: "JWKS probe",
            fingerprint: fp,
          }),
        );
      }
    }
  }
  return findings;
}