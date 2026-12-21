import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { X509Certificate } from "node:crypto";
import type { CbomFinding } from "../types.js";
import { findingFingerprint, findingId } from "../fingerprint.js";

function inspectCert(buf: Buffer, root: string, file: string): CbomFinding[] {
  const findings: CbomFinding[] = [];
  try {
    const cert = new X509Certificate(buf);
    const key = cert.publicKey.asymmetricKeyType;
    const bits = cert.publicKey.asymmetricKeyDetails?.modulusLength;
    const alg = `${key ?? "unknown"}${bits ? `-${bits}` : ""}`;
    const isP256 =
      alg.includes("ec") &&
      (cert.subject.includes("CN=") || true) &&
      (bits === 256 || cert.toString().includes("prime256v1"));

    if (key === "rsa" || key === "ec" || isP256) {
      const rel = relative(root, file).replaceAll("\\", "/");
      const rule_id = "cert.classical-pqc-review";
      const fp = findingFingerprint({
        rule_id,
        source: "cert",
        location: { path: rel, line: null },
        match: alg,
      });
      findings.push({
        id: findingId(fp),
        source: "cert",
        rule_id,
        algorithm: alg,
        role: "cert",
        location: { path: rel, line: null, snippet: cert.subject },
        quantum_impact: "shor_broken",
        nist_status: "transition",
        policy_violations: [],
        recommended: ["P-384", "ML-DSA-65", "X25519MLKEM768"],
        priority: "P1",
        severity: "warning",
        notes: `notAfter=${cert.validTo}`,
        fingerprint: fp,
      });
    }
  } catch {
    // skip invalid pem
  }
  return findings;
}

export function scanCertDir(root: string, certDir: string): CbomFinding[] {
  const abs = certDir.startsWith("/") ? certDir : join(root, certDir);
  const findings: CbomFinding[] = [];
  let names: string[];
  try {
    names = readdirSync(abs);
  } catch {
    return findings;
  }
  for (const name of names) {
    const p = join(abs, name);
    if (!statSync(p).isFile()) continue;
    if (!/\.(pem|crt|cer)$/i.test(name)) continue;
    findings.push(...inspectCert(readFileSync(p), root, p));
  }
  return findings;
}