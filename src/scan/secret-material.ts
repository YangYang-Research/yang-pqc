import { relative } from "node:path";
import type { CbomFinding, PolicyRule } from "../types.js";
import { openFinding } from "../finding.js";
import { findingFingerprint, findingId } from "../fingerprint.js";
import { internString } from "./intern.js";
import type { ScanFileStore } from "./file-store.js";
import type { ScanInventory } from "./inventory.js";
import type { ScanPathProgress } from "./progress.js";

const HMAC_CALL = /\b(?:Keys\.)?hmacShaKeyFor\s*\(|\bsignWith\s*\(|\bSecretKey(?:Spec)?\b/;
const STRING_LIT = /["']([^"']+)["']/;
const BASE64_DECODE = /(?:Decoders\.)?BASE64(?:URL)?\.decode\s*\(\s*["']([^"']+)["']/;
const KEYISH_LINE = /secret|hmac|signing.?key|\bkey\b/i;
const CONFIG_DEFAULT = /\$\{([A-Za-z_][A-Za-z0-9_]*):([^}]+)\}/g;
const SENSITIVE_NAME = /secret|password|passwd|token|api[_-]?key|private[_-]?key|client[_-]?secret|credential|signing/i;
const CLIENT_SECRET = /client_secret["']?\s*[:=]\s*["']?([A-Za-z0-9_-]{20,})/i;
const HMAC_MIN_BYTES = 64;

const DEDICATED_RULE_IDS = new Set(["jwt-hmac-short-key", "config-secret-default", "secret-client-secret"]);

export function isDedicatedSecretRule(ruleId: string): boolean {
  return DEDICATED_RULE_IDS.has(ruleId);
}

function ruleById(rules: PolicyRule[], id: string): PolicyRule | undefined {
  return rules.find((rule) => rule.id === id);
}

function findingFromRule(
  rule: PolicyRule,
  source: CbomFinding["source"],
  rel: string,
  line: number,
  snippet: string,
  algorithm: string,
): CbomFinding {
  const fp = findingFingerprint({
    rule_id: rule.id,
    source,
    location: { path: rel, line },
    match: algorithm,
  });
  return openFinding({
    id: findingId(fp),
    source,
    rule_id: internString(rule.id),
    algorithm: internString(algorithm),
    role: internString(rule.category),
    location: { path: internString(rel), line, snippet: snippet.trim().slice(0, 200) },
    post_quantum_impact: rule.post_quantum,
    nist_status: rule.nist_status,
    policy_violations: rule.policy_violations ?? [],
    recommended: rule.recommend,
    priority: rule.priority,
    severity: rule.severity,
    fingerprint: fp,
  });
}

function keyByteLength(literal: string, base64: boolean): number {
  if (!base64) return Buffer.byteLength(literal, "utf8");
  const decoded = Buffer.from(literal, "base64");
  return decoded.length > 0 ? decoded.length : Buffer.byteLength(literal, "utf8");
}

function shannonEntropy(value: string): number {
  if (!value) return 0;
  const freq = new Map<string, number>();
  for (const ch of value) freq.set(ch, (freq.get(ch) ?? 0) + 1);
  let bits = 0;
  for (const count of freq.values()) {
    const p = count / value.length;
    bits -= p * Math.log2(p);
  }
  return bits;
}

function literalOn(text: string): { literal: string; base64: boolean } | undefined {
  const decoded = BASE64_DECODE.exec(text);
  if (decoded?.[1]) return { literal: decoded[1], base64: true };
  const quoted = STRING_LIT.exec(text);
  if (quoted?.[1]) return { literal: quoted[1], base64: false };
  return undefined;
}

function scanHmacLines(
  text: string,
  rule: PolicyRule,
  rel: string,
  source: CbomFinding["source"],
): CbomFinding[] {
  const out: CbomFinding[] = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!HMAC_CALL.test(line)) continue;
    const window = `${line}\n${lines[i + 1] ?? ""}`;
    let measured = literalOn(window);
    if (!measured) {
      for (let back = i - 1; back >= 0 && back >= i - 4; back--) {
        const prev = lines[back]!;
        if (!KEYISH_LINE.test(prev)) continue;
        measured = literalOn(prev);
        if (measured) break;
      }
    }
    if (!measured) continue;
    const bytes = keyByteLength(measured.literal, measured.base64);
    if (bytes >= HMAC_MIN_BYTES) continue;
    out.push(findingFromRule(rule, source, rel, i + 1, line, `HMAC key ${bytes} bytes`));
  }
  return out;
}

function scanConfigDefaults(text: string, rule: PolicyRule, rel: string): CbomFinding[] {
  const out: CbomFinding[] = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    CONFIG_DEFAULT.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = CONFIG_DEFAULT.exec(line)) !== null) {
      const name = match[1]!;
      const value = match[2]!.trim().replace(/^['"]|['"]$/g, "");
      if (!value || value.startsWith("${")) continue;
      if (!SENSITIVE_NAME.test(name)) continue;
      if (/^(https?:\/\/|\/)/i.test(value)) continue;
      if (value.length < 16 && shannonEntropy(value) < 3.5) continue;
      out.push(findingFromRule(rule, "config", rel, i + 1, `${name} default redacted`, `${name} default`));
    }
  }
  return out;
}

function scanClientSecrets(
  text: string,
  rule: PolicyRule,
  rel: string,
  source: CbomFinding["source"],
): CbomFinding[] {
  const out: CbomFinding[] = [];
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!CLIENT_SECRET.test(line)) continue;
    out.push(findingFromRule(rule, source, rel, i + 1, "client_secret: [redacted]", "client_secret"));
  }
  return out;
}

function scanPaths(
  inventory: ScanInventory,
  paths: string[],
  store: ScanFileStore,
  scan: (text: string, rel: string) => CbomFinding[],
  onPath?: ScanPathProgress,
): CbomFinding[] {
  const out: CbomFinding[] = [];
  for (const abs of paths) {
    const rel = relative(inventory.scanRoot, abs).replaceAll("\\", "/");
    onPath?.(rel);
    const read = store.getText(abs);
    if (!read.ok) continue;
    out.push(...scan(read.text, rel));
  }
  return out;
}

export function scanSecretMaterial(
  inventory: ScanInventory,
  rules: PolicyRule[],
  store: ScanFileStore,
  onPath?: ScanPathProgress,
): CbomFinding[] {
  const hmac = ruleById(rules, "jwt-hmac-short-key");
  const defaults = ruleById(rules, "config-secret-default");
  const client = ruleById(rules, "secret-client-secret");
  const findings: CbomFinding[] = [];

  if (hmac) {
    findings.push(
      ...scanPaths(
        inventory,
        inventory.codePaths,
        store,
        (text, rel) => scanHmacLines(text, hmac, rel, "code"),
        onPath,
      ),
      ...scanPaths(
        inventory,
        inventory.configPaths,
        store,
        (text, rel) => scanHmacLines(text, hmac, rel, "config"),
        onPath,
      ),
    );
  }
  if (defaults) {
    findings.push(
      ...scanPaths(
        inventory,
        inventory.configPaths,
        store,
        (text, rel) => scanConfigDefaults(text, defaults, rel),
        onPath,
      ),
    );
  }
  if (client) {
    findings.push(
      ...scanPaths(
        inventory,
        inventory.codePaths,
        store,
        (text, rel) => scanClientSecrets(text, client, rel, "code"),
        onPath,
      ),
      ...scanPaths(
        inventory,
        inventory.configPaths,
        store,
        (text, rel) => scanClientSecrets(text, client, rel, "config"),
        onPath,
      ),
      ...scanPaths(
        inventory,
        inventory.docPaths,
        store,
        (text, rel) => scanClientSecrets(text, client, rel, "config"),
        onPath,
      ),
    );
  }
  return findings;
}
