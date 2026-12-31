import { createPrivateKey, createPublicKey, X509Certificate } from "node:crypto";
import { relative } from "node:path";
import { loadPolicyPack } from "../policy/load.js";
import type { CbomFinding, PolicyRule } from "../types.js";
import { openFinding } from "../finding.js";
import { findingFingerprint, findingId } from "../fingerprint.js";
import type { ScanInventory } from "./inventory.js";
import type { ScanFileStore } from "./file-store.js";
import { type ScanContentCache, hashBufferSha384 } from "./content-cache.js";
import type { ScanPathProgress } from "./progress.js";

export type CachedMaterialHit = {
  rule_id: string;
  line: number | null;
  match: string;
  snippet: string;
  role: string;
  algorithm: string;
  post_quantum_impact?: CbomFinding["post_quantum_impact"];
  nist_status?: CbomFinding["nist_status"];
  policy_violations?: string[];
  recommended: string[];
  priority?: CbomFinding["priority"];
  severity?: CbomFinding["severity"];
  notes?: string;
  key_profile?: KeyProfile;
};
import { internString } from "./intern.js";
import { formatEmbeddedCertSnippet } from "./cert-snippet.js";
import { classicalCertRuleIdForKey } from "./cert-rule-route.js";
import { buildKeyProfile, detectPqAlgorithmInText } from "./key-profile.js";
import { algorithmLabelForPem, inferKeyProfileFromPem } from "./pem-spki-infer.js";
import type { KeyProfile } from "../types.js";

export { isKeyMaterialFileName } from "./routes.js";

function ruleMeta(rules: PolicyRule[], id: string): PolicyRule | undefined {
  return rules.find((r) => r.id === id);
}

function hitToFinding(
  h: CachedMaterialHit,
  rules: PolicyRule[],
  root: string,
  absFile: string,
  keyProfile?: KeyProfile,
): CbomFinding {
  const rel = internString(relative(root, absFile).replaceAll("\\", "/"));
  const ruleId = internString(h.rule_id);
  const rule = ruleMeta(rules, h.rule_id);
  const fp = findingFingerprint({
    rule_id: ruleId,
    source: "cert",
    location: { path: rel, line: h.line },
    match: h.match,
  });
  return openFinding({
    id: findingId(fp),
    source: "cert",
    rule_id: ruleId,
    algorithm: internString(h.algorithm),
    role: internString(h.role),
    location: { path: rel, line: h.line, snippet: h.snippet },
    post_quantum_impact: h.post_quantum_impact ?? rule?.post_quantum ?? "shor_broken",
    nist_status: h.nist_status ?? rule?.nist_status ?? "transition",
    policy_violations: h.policy_violations ?? rule?.policy_violations ?? [],
    recommended: h.recommended.length ? h.recommended : rule?.recommend?.length ? rule.recommend : ["ML-DSA-65", "ML-KEM-768"],
    priority: h.priority ?? rule?.priority ?? "P1",
    severity: h.severity ?? rule?.severity ?? "high",
    notes: h.notes,
    fingerprint: fp,
    ...(keyProfile ? { key_profile: keyProfile } : {}),
  });
}

function pushHit(
  hits: CachedMaterialHit[],
  partial: Pick<CachedMaterialHit, "line" | "match" | "snippet" | "role" | "algorithm"> & Partial<CachedMaterialHit>,
  rules: PolicyRule[],
  ruleId: string,
): void {
  const rule = ruleMeta(rules, ruleId);
  hits.push({
    rule_id: ruleId,
    line: partial.line ?? null,
    match: partial.match,
    snippet: partial.snippet,
    role: partial.role,
    algorithm: partial.algorithm,
    post_quantum_impact: partial.post_quantum_impact ?? rule?.post_quantum ?? "shor_broken",
    nist_status: partial.nist_status ?? rule?.nist_status ?? "transition",
    policy_violations: partial.policy_violations ?? rule?.policy_violations ?? [],
    recommended: partial.recommended ?? rule?.recommend ?? [],
    priority: partial.priority ?? rule?.priority ?? "P1",
    severity: partial.severity ?? rule?.severity ?? "high",
    notes: partial.notes,
    key_profile: partial.key_profile,
  });
}

function ruleForAsymmetricKeyType(keyType: string | undefined): string {
  switch (keyType) {
    case "rsa":
      return "rsa-classical";
    case "ec":
      return "ecdsa-ecdh-kex";
    case "ed25519":
    case "x25519":
      return "x25519-x448-classical-kex";
    case "dsa":
      return "dh-dsa-classical";
    default:
      return "asymmetric-pkcs8-pem";
  }
}

function lineNo(text: string, index: number): number {
  return text.slice(0, index).split("\n").length;
}

function inspectPemText(text: string, rules: PolicyRule[], hits: CachedMaterialHit[]): void {
  const certBlocks = text.match(/-----BEGIN CERTIFICATE-----[\s\S]*?-----END CERTIFICATE-----/g);
  if (certBlocks) {
    for (const block of certBlocks) {
      try {
        const cert = new X509Certificate(block);
        const key = cert.publicKey.asymmetricKeyType;
        const namedCurve = cert.publicKey.asymmetricKeyDetails?.namedCurve;
        const pqInCert = detectPqAlgorithmInText(block);
        if (pqInCert) {
          const idx = text.indexOf(block);
          const profile = buildKeyProfile({ textContext: block });
          pushHit(
            hits,
            {
              line: idx >= 0 ? lineNo(text, idx) : null,
              match: profile.label,
              snippet: cert.subject,
              role: "cert",
              algorithm: profile.label,
              post_quantum_impact: "ok",
              nist_status: "allowed",
              priority: "P3",
              severity: "low",
              notes: "PQ certificate or SPKI",
            },
            rules,
            "inv-ml-kem",
          );
          const last = hits[hits.length - 1]!;
          last.rule_id = profile.kind === "pq_sig" ? "inv-ml-dsa" : "inv-ml-kem";
          last.key_profile = profile;
          continue;
        }
        if (key === "rsa" || key === "ec") {
          const bits = cert.publicKey.asymmetricKeyDetails?.modulusLength;
          const profile = buildKeyProfile({ keyType: key, bits, namedCurve, textContext: block });
          const alg = profile.label;
          const idx = text.indexOf(block);
          const ruleId =
            classicalCertRuleIdForKey(key ?? "", bits, namedCurve) ?? "tls-x509-classical-key";
          pushHit(
            hits,
            {
              line: idx >= 0 ? lineNo(text, idx) : null,
              match: alg,
              snippet: formatEmbeddedCertSnippet(cert.subject, alg),
              role: "cert",
              algorithm: alg,
              key_profile: profile,
            },
            rules,
            ruleId,
          );
        }
      } catch {
        // skip malformed
      }
    }
  }

  const pemHeader = /-----BEGIN ([A-Z0-9 ]+)-----/g;
  let hm: RegExpExecArray | null;
  while ((hm = pemHeader.exec(text)) !== null) {
    const label = hm[1];
    const line = lineNo(text, hm.index);
    if (label.includes("CERTIFICATE")) continue;

    const blockRe = new RegExp(
      `-----BEGIN ${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-----[\\s\\S]*?-----END ${label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}-----`,
    );
    const block = text.match(blockRe)?.[0];
    if (!block) continue;

    let ruleId = "asymmetric-pkcs8-pem";
    let alg = algorithmLabelForPem(block, label);
    let profile: KeyProfile | undefined =
      inferKeyProfileFromPem(block, label) ??
      buildKeyProfile({ pemLabel: label, textContext: block });

    try {
      const isPrivate = /PRIVATE KEY/.test(label);
      const keyObj = isPrivate ? createPrivateKey(block) : createPublicKey(block);
      profile = buildKeyProfile({
        keyType: keyObj.asymmetricKeyType,
        bits: keyObj.asymmetricKeyDetails?.modulusLength,
        namedCurve: keyObj.asymmetricKeyDetails?.namedCurve,
        pemLabel: label,
        textContext: block,
      });
      alg = profile.label;
      ruleId = ruleForAsymmetricKeyType(keyObj.asymmetricKeyType);
      if (profile.grade === "pq_ready") ruleId = profile.kind === "pq_sig" ? "inv-ml-dsa" : "inv-ml-kem";
    } catch {
      alg = profile.label;
      if (profile.kind === "rsa" || /RSA/.test(label)) ruleId = "rsa-classical";
      else if (profile.kind === "ecdsa" || /EC/.test(label)) ruleId = "ecdsa-ecdh-kex";
      else if (profile.kind === "dsa" || /DSA/.test(label)) ruleId = "dh-dsa-classical";
      else if (/OPENSSH/.test(label)) ruleId = "asymmetric-openssh-pub";
    }

    const role = /PUBLIC/.test(label) ? "public_key" : /PRIVATE/.test(label) ? "private_key" : "key_pem";
    pushHit(hits, { line, match: alg, snippet: label, role, algorithm: alg, key_profile: profile }, rules, ruleId);
  }
}

function inspectSshPub(text: string, rules: PolicyRule[], hits: CachedMaterialHit[]): void {
  const lines = text.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^(ssh-(?:rsa|dss|ed25519)|ecdsa-sha2-nistp\d+)\s+/.exec(line);
    if (!m) continue;
    const pref = m[1];
    let ruleId = "asymmetric-openssh-pub";
    if (pref === "ssh-rsa") ruleId = "rsa-classical";
    else if (pref === "ssh-dss") ruleId = "dh-dsa-classical";
    else if (pref === "ssh-ed25519") ruleId = "x25519-x448-classical-kex";
    else if (pref.startsWith("ecdsa-sha2")) ruleId = "ecdsa-ecdh-kex";
    const profile = buildKeyProfile({ sshPrefix: pref, textContext: line });
    pushHit(
      hits,
      {
        line: i + 1,
        match: profile.label,
        snippet: line.slice(0, 120),
        role: "public_key",
        algorithm: profile.label,
        key_profile: profile,
      },
      rules,
      ruleId,
    );
  }
}

/** Scan a single ssh public key / authorized_keys text (e.g. `~/.ssh/id_ed25519.pub`). */
export function findingsFromSshKeyText(
  relPath: string,
  text: string,
  rules: PolicyRule[],
): CbomFinding[] {
  const hits: CachedMaterialHit[] = [];
  inspectSshPub(text, rules, hits);
  const path = internString(relPath);
  return hits.map((h) => {
    const ruleId = internString(h.rule_id);
    const fp = findingFingerprint({
      rule_id: ruleId,
      source: "cert",
      location: { path, line: h.line },
      match: h.match,
    });
    const rule = ruleMeta(rules, h.rule_id);
    return openFinding({
      id: findingId(fp),
      source: "cert",
      rule_id: ruleId,
      algorithm: internString(h.algorithm),
      role: internString(h.role),
      location: { path, line: h.line, snippet: h.snippet },
      post_quantum_impact: h.post_quantum_impact ?? rule?.post_quantum ?? "shor_broken",
      nist_status: h.nist_status ?? rule?.nist_status ?? "transition",
      policy_violations: h.policy_violations ?? rule?.policy_violations ?? [],
      recommended: h.recommended.length ? h.recommended : (rule?.recommend ?? []),
      priority: h.priority ?? rule?.priority ?? "P1",
      severity: h.severity ?? rule?.severity ?? "high",
      notes: h.notes,
      fingerprint: fp,
      ...(h.key_profile ? { key_profile: h.key_profile } : {}),
    });
  });
}

function inspectBuffer(buf: Buffer, absFile: string, rules: PolicyRule[]): CachedMaterialHit[] {
  const text = buf.toString("utf8");
  const hits: CachedMaterialHit[] = [];
  if (/-----BEGIN /.test(text)) inspectPemText(text, rules, hits);
  if (/\.pub$/i.test(absFile) || /^ssh-/.test(text.trim()) || /authorized_keys/i.test(absFile)) {
    inspectSshPub(text, rules, hits);
  }
  return hits;
}

export function scanKeyAtFile(
  absRoot: string,
  absFile: string,
  rules: PolicyRule[],
  store: ScanFileStore,
  cache?: ScanContentCache,
): CbomFinding[] {
  const buf = store.getBuffer(absFile);
  if (!buf) return [];
  const hash = hashBufferSha384(buf);
  let hits: CachedMaterialHit[] | undefined = cache?.get<CachedMaterialHit[]>(hash);
  if (!hits) {
    hits = inspectBuffer(buf, absFile, rules);
    cache?.set(hash, hits);
  }
  return hits.map((h) => hitToFinding(h, rules, absRoot, absFile, h.key_profile));
}

export async function scanKeyMaterial(
  inventory: ScanInventory,
  packId: string,
  store: ScanFileStore,
  cache?: ScanContentCache,
  onPath?: ScanPathProgress,
): Promise<CbomFinding[]> {
  const absRoot = inventory.scanRoot;
  const { rules } = loadPolicyPack(packId);

  const batches = await Promise.all(
    inventory.keyPaths.map(async (absFile) => {
      const rel = relative(absRoot, absFile).replaceAll("\\", "/");
      onPath?.(rel);
      return scanKeyAtFile(absRoot, absFile, rules, store, cache);
    }),
  );

  return batches.flat();
}