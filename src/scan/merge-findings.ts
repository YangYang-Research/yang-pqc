import { createHash } from "node:crypto";
import type { CbomFinding, NistStatus, PostQuantumImpact, Priority, Severity } from "../types.js";
import { findingId } from "../fingerprint.js";
import { openFinding } from "../finding.js";
import { isComplianceTrackingFinding } from "./compliance-tracking.js";

const SHA1_RULES = new Set([
  "md5-sha1",
  "nist-sha1-disallowed",
  "nist8547-sha1",
  "sp131a-sha1",
]);
const DES_RULES = new Set(["des-3des-weak", "sp131a-des", "pci-des-export", "pci-export-cipher"]);
const HASH256_RULES = new Set([
  "bsi-sha256-interim",
  "cnsa-hash-not-sha384",
  "hash-sha256-internal",
  "android-jvm-crypto-weak",
]);
const ED_CLASSICAL_RULES = new Set([
  "x25519-x448-classical-kex",
  "cnsa-eddsa-transition",
  "nsa-eddsa",
  "jwt-classical-asymmetric",
  "nist8547-ec-pk",
  "nsa-p256-cert",
  "ecdsa-ecdh-kex",
]);
const CLASSICAL_PK_RULES = new Set([
  "cnsa-classical-pk",
  "nist-rsa-any",
  "bsi-classical-rsa-only",
  "nist8547-rsa-pk",
  "eu-classical-pki",
]);

const PRI_RANK: Record<Priority, number> = { P1: 0, P2: 1, P3: 2, P4: 3, P5: 4 };
const SEV_RANK: Record<Severity, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
  none: 4,
};
const PQ_RANK: Record<PostQuantumImpact, number> = {
  shor_broken: 0,
  grover_weakened: 1,
  classical_weak: 2,
  ok: 3,
};
const NIST_RANK: Record<NistStatus, number> = {
  disallowed: 0,
  deprecated: 1,
  transition: 2,
  allowed: 3,
};

export function canonicalRuleId(ruleId: string): string {
  return ruleId.startsWith("ast.") ? ruleId.slice(4) : ruleId;
}

function mergeFamily(ruleId: string): string {
  const id = canonicalRuleId(ruleId);
  if (SHA1_RULES.has(id)) return "sha1-md5";
  if (DES_RULES.has(id)) return "des-3des";
  if (HASH256_RULES.has(id)) return "sha256-hash";
  if (ED_CLASSICAL_RULES.has(id)) return "ed-classical";
  if (CLASSICAL_PK_RULES.has(id)) return "classical-pk";
  return id;
}

function groupKey(f: CbomFinding): string {
  if (f.source === "dependency" && f.package) {
    return `dep\0${f.package.ecosystem}\0${f.package.name}\0${f.package.version}\0${f.location.path}`;
  }
  const line = f.location.line ?? 0;
  if (isComplianceTrackingFinding(f)) {
    return `track\0${f.source}\0${f.location.path}\0${line}\0${canonicalRuleId(f.rule_id)}`;
  }
  return `${f.source}\0${f.location.path}\0${line}\0${mergeFamily(f.rule_id)}`;
}

function mergedFingerprintKey(key: string): string {
  return createHash("sha384").update(key).digest("hex");
}

function uniqueSorted(values: string[]): string[] {
  return [...new Set(values)].sort((a, b) => a.localeCompare(b));
}

function pickPrimary(group: CbomFinding[]): CbomFinding {
  return [...group].sort((a, b) => {
    const aAst = a.rule_id.startsWith("ast.") ? 1 : 0;
    const bAst = b.rule_id.startsWith("ast.") ? 1 : 0;
    if (aAst !== bAst) return aAst - bAst;
    const pd = PRI_RANK[a.priority] - PRI_RANK[b.priority];
    if (pd !== 0) return pd;
    const sd = SEV_RANK[a.severity] - SEV_RANK[b.severity];
    if (sd !== 0) return sd;
    return canonicalRuleId(a.rule_id).localeCompare(canonicalRuleId(b.rule_id));
  })[0]!;
}

function mergeScalarFields(group: CbomFinding[]): Pick<
  CbomFinding,
  "post_quantum_impact" | "nist_status" | "priority" | "severity"
> {
  let post_quantum_impact: PostQuantumImpact = "ok";
  let nist_status: NistStatus = "allowed";
  let priority: Priority = "P5";
  let severity: Severity = "info";
  for (const f of group) {
    if (PQ_RANK[f.post_quantum_impact] < PQ_RANK[post_quantum_impact]) {
      post_quantum_impact = f.post_quantum_impact;
    }
    if (NIST_RANK[f.nist_status] < NIST_RANK[nist_status]) {
      nist_status = f.nist_status;
    }
    if (PRI_RANK[f.priority] < PRI_RANK[priority]) {
      priority = f.priority;
    }
    if (SEV_RANK[f.severity] < SEV_RANK[severity]) {
      severity = f.severity;
    }
  }
  return { post_quantum_impact, nist_status, priority, severity };
}

export function mergeCrossPolicyFindings(
  findings: CbomFinding[],
  ruleOwners: Map<string, string>,
): CbomFinding[] {
  const buckets = new Map<string, CbomFinding[]>();
  for (const f of findings) {
    const key = groupKey(f);
    const bucket = buckets.get(key);
    if (bucket) bucket.push(f);
    else buckets.set(key, [f]);
  }

  const out: CbomFinding[] = [];
  for (const [key, group] of buckets) {
    if (group.length === 1) {
      out.push(group[0]!);
      continue;
    }

    const primary = pickPrimary(group);
    const policies = uniqueSorted(
      group.map((f) => ruleOwners.get(canonicalRuleId(f.rule_id)) ?? "unknown"),
    );
    const rule_ids = uniqueSorted(group.map((f) => canonicalRuleId(f.rule_id)));
    const policy_violations = uniqueSorted(group.flatMap((f) => f.policy_violations));
    const recommended = uniqueSorted(group.flatMap((f) => f.recommended));
    const fp = mergedFingerprintKey(key);
    const merged = mergeScalarFields(group);
    const base = openFinding({
      id: findingId(fp),
      source: primary.source,
      rule_id: primary.rule_id,
      policies: policies.length > 1 ? policies : undefined,
      rule_ids: rule_ids.length > 1 ? rule_ids : undefined,
      algorithm: primary.algorithm,
      role: primary.role,
      location: primary.location,
      post_quantum_impact: merged.post_quantum_impact,
      nist_status: merged.nist_status,
      policy_violations,
      recommended,
      priority: merged.priority,
      severity: merged.severity,
      fingerprint: fp,
      package: primary.package,
      crypto_role: primary.crypto_role,
      known_algorithms: primary.known_algorithms,
      pqc_posture: primary.pqc_posture,
      confidence: primary.confidence,
      notes: primary.notes,
      found: primary.found,
    });
    out.push(base);
  }

  return out.sort(
    (a, b) =>
      a.location.path.localeCompare(b.location.path) || (a.location.line ?? 0) - (b.location.line ?? 0),
  );
}

export function dedupeFindings(findings: CbomFinding[]): CbomFinding[] {
  const seen = new Set<string>();
  const out: CbomFinding[] = [];
  for (const f of findings) {
    if (seen.has(f.fingerprint)) continue;
    seen.add(f.fingerprint);
    out.push(f);
  }
  return out;
}