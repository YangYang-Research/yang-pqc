import { spawn } from "node:child_process";
import type { CbomFinding } from "../types.js";
import type { ParsedTlsTarget } from "./tls-target.js";
import { openFinding } from "../finding.js";
import { findingFingerprint, findingId } from "../fingerprint.js";
import { internString } from "./intern.js";

export type TlsPqOfferStatus =
  | "hybrid_negotiated"
  | "classical_only"
  | "handshake_failed"
  | "openssl_unavailable"
  | "inconclusive";

export interface TlsPqOfferResult {
  status: TlsPqOfferStatus;
  detail: string;
  group: string;
  protocol?: string;
  cipher?: string;
}

const PQ_GROUPS = ["X25519MLKEM768", "mlkem768", "SecP256r1MLKEM768", "P256MLKEM768"] as const;

export function parseOpenSslBriefOutput(stdout: string, stderr: string): {
  protocol?: string;
  cipher?: string;
  established: boolean;
} {
  const text = `${stdout}\n${stderr}`;
  const established =
    /CONNECTION ESTABLISHED/i.test(text) ||
    (/Cipher\s*:/i.test(text) && !/Cipher\s*:\s*\(NONE\)/i.test(text));
  const protocol =
    /Protocol(?:\s+version)?\s*:\s*(\S+)/i.exec(text)?.[1];
  const cipher =
    /Cipher\s*:\s*(\S+)/i.exec(text)?.[1] ||
    /New,\s+([^\s,]+)/i.exec(text)?.[1];
  return { protocol, cipher, established };
}

function hybridCipherName(cipher: string | undefined): boolean {
  if (!cipher) return false;
  return /MLKEM|KYBER|X25519MLKEM|P256MLKEM|SecP256r1MLKEM/i.test(cipher);
}

export function classifyPqOfferProbe(
  group: string,
  opensslOut: { protocol?: string; cipher?: string; established: boolean },
  errMsg?: string,
): TlsPqOfferResult {
  if (opensslOut.established && hybridCipherName(opensslOut.cipher)) {
    return {
      status: "hybrid_negotiated",
      detail: `Server negotiated hybrid cipher with -groups ${group}`,
      group,
      protocol: opensslOut.protocol,
      cipher: opensslOut.cipher,
    };
  }
  if (opensslOut.established) {
    return {
      status: "classical_only",
      detail: `TLS OK with PQ group offer but cipher is classical (${opensslOut.cipher ?? "?"})`,
      group,
      protocol: opensslOut.protocol,
      cipher: opensslOut.cipher,
    };
  }
  if (errMsg && /unknown|invalid|no groups|protocol/i.test(errMsg)) {
    return {
      status: "openssl_unavailable",
      detail: errMsg.slice(0, 200),
      group,
    };
  }
  if (errMsg && /alert|middle|reset|timeout|verify error/i.test(errMsg)) {
    return {
      status: "inconclusive",
      detail: errMsg.slice(0, 200),
      group,
    };
  }
  return {
    status: "handshake_failed",
    detail: errMsg?.slice(0, 200) ?? "PQ offer handshake failed",
    group,
  };
}

async function opensslSClient(
  host: string,
  port: number,
  servername: string,
  group: string,
): Promise<{ out: ReturnType<typeof parseOpenSslBriefOutput>; err?: string }> {
  return new Promise((resolve) => {
    const args = [
      "s_client",
      "-connect",
      `${host}:${port}`,
      "-servername",
      servername,
      "-groups",
      group,
      "-brief",
      "-tls1_3",
      "-ign_eof",
    ];
    const child = spawn("openssl", args, {
      env: { ...process.env, OPENSSL_CONF: "/dev/null" },
    });
    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      resolve({
        out: parseOpenSslBriefOutput(stdout, stderr),
        err: "OpenSSL s_client timed out",
      });
    }, 20_000);
    child.stdout.on("data", (c) => {
      stdout += c.toString();
    });
    child.stderr.on("data", (c) => {
      stderr += c.toString();
    });
    child.on("error", (e) => {
      clearTimeout(timer);
      resolve({
        out: parseOpenSslBriefOutput(stdout, stderr),
        err: e.message,
      });
    });
    child.on("close", (code) => {
      clearTimeout(timer);
      const out = parseOpenSslBriefOutput(stdout, stderr);
      const err =
        code !== 0 && !out.established
          ? stderr.trim() || `openssl exited ${code}`
          : undefined;
      resolve({ out, err });
    });
    child.stdin.end("\n");
  });
}

/** Active RFC 10024-style probe: ClientHello prefers hybrid KEM (OpenSSL `-groups`). */
export async function probeTlsPqOffer(target: ParsedTlsTarget): Promise<TlsPqOfferResult | null> {
  if (target.mode !== "direct") return null;
  for (const group of PQ_GROUPS) {
    const { out, err } = await opensslSClient(target.host, target.port, target.sni, group);
    const result = classifyPqOfferProbe(group, out, err);
    if (result.status !== "openssl_unavailable") return result;
  }
  return {
    status: "openssl_unavailable",
    detail: "OpenSSL missing or no PQ group support (-groups X25519MLKEM768)",
    group: PQ_GROUPS[0]!,
  };
}

export function findingsFromTlsPqOffer(display: string, offer: TlsPqOfferResult): CbomFinding[] {
  const path = internString(display);
  const findings: CbomFinding[] = [];

  const base = (ruleId: string, fields: Partial<CbomFinding> & { match: string }) => {
    const rid = internString(ruleId);
    const fp = findingFingerprint({
      rule_id: rid,
      source: "cert",
      location: { path, line: null },
      match: fields.match,
    });
    findings.push(
      openFinding({
        id: findingId(fp),
        source: "cert",
        rule_id: rid,
        role: internString("tls"),
        location: { path, line: null, snippet: offer.detail.slice(0, 200) },
        post_quantum_impact: fields.post_quantum_impact ?? "classical_weak",
        nist_status: fields.nist_status ?? "transition",
        policy_violations: fields.policy_violations ?? [],
        recommended: fields.recommended ?? [],
        priority: fields.priority ?? "P2",
        severity: fields.severity ?? "medium",
        notes: fields.notes,
        algorithm: fields.algorithm ? internString(fields.algorithm) : undefined,
        fingerprint: fp,
      }),
    );
  };

  switch (offer.status) {
    case "hybrid_negotiated":
      base("tls-pq-hybrid-offer-accepted", {
        match: offer.cipher ?? offer.group,
        post_quantum_impact: "ok",
        nist_status: "allowed",
        policy_violations: ["rfc10024.hybrid_offer_accepted"],
        recommended: ["Track hybrid TLS rollout"],
        priority: "P3",
        severity: "low",
        notes: `Active PQ offer accepted (-groups ${offer.group})`,
        algorithm: offer.cipher ?? offer.group,
      });
      break;
    case "classical_only":
      base("tls-pq-offer-classical-fallback", {
        match: offer.cipher ?? "classical",
        post_quantum_impact: "shor_broken",
        nist_status: "transition",
        policy_violations: ["rfc10024.hybrid_offer_not_negotiated"],
        recommended: ["Enable hybrid PQ TLS on endpoint", "Pilot X25519MLKEM768"],
        priority: "P2",
        severity: "medium",
        notes: `PQ group offered, negotiated classical (-groups ${offer.group})`,
        algorithm: offer.cipher,
      });
      break;
    case "handshake_failed":
      base("tls-pq-offer-handshake-failed", {
        match: offer.group,
        post_quantum_impact: "classical_weak",
        nist_status: "transition",
        policy_violations: ["rfc10024.hybrid_offer_failed"],
        recommended: ["Retry with standard TLS probe", "Check PQ middleware"],
        priority: "P2",
        severity: "medium",
        notes: offer.detail,
      });
      break;
    case "inconclusive":
      base("tls-pq-probe-inconclusive", {
        match: offer.group,
        post_quantum_impact: "classical_weak",
        nist_status: "transition",
        policy_violations: [],
        recommended: ["Check middlebox", "Retry from clean network"],
        priority: "P2",
        severity: "medium",
        notes: `PQ offer inconclusive: ${offer.detail}`,
      });
      break;
    default:
      break;
  }
  return findings;
}

export async function findingsFromTlsPqOffers(urls: string[]): Promise<CbomFinding[]> {
  const { parseTlsScanUrl } = await import("./tls-target.js");
  const unique = [...new Set(urls.map((u) => u.trim()).filter(Boolean))];
  const out: CbomFinding[] = [];
  for (const raw of unique) {
    let target: import("./tls-target.js").ParsedTlsTarget;
    try {
      target = parseTlsScanUrl(raw);
    } catch {
      continue;
    }
    if (target.mode !== "direct") continue;
    const offer = await probeTlsPqOffer(target);
    if (offer) out.push(...findingsFromTlsPqOffer(target.display, offer));
  }
  return out;
}