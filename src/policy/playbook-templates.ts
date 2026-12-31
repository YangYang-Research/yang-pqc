import type { PolicyRule } from "../types.js";
import type { PlaybookRef, PlaybookStackHints } from "../types.js";

const SYNTHETIC_PROBE_RULES: { id: string; ref: PlaybookRef }[] = [
  {
    id: "tls-hybrid-observed",
    ref: {
      summary: "Hybrid PQ TLS cipher negotiated on endpoint",
      steps: ["Record endpoint in PQ TLS inventory", "Monitor RFC 10024 draft drift"],
      agent_prompt: "Document hybrid TLS endpoints and owners; ensure monitoring covers cipher suite changes.",
    },
  },
  {
    id: "tls-pq-hybrid-offer-accepted",
    ref: {
      summary: "Active PQ offer probe: server accepted hybrid KEM",
      steps: ["Keep endpoint on PQ TLS pilot list", "Validate clients support hybrid"],
      agent_prompt: "Confirm hybrid PQ TLS is intentional and list dependent client populations.",
    },
  },
  {
    id: "tls-pq-offer-handshake-failed",
    ref: {
      summary: "PQ TLS offer handshake failed",
      steps: ["Retry probe", "Check server PQ TLS support and middleboxes"],
      agent_prompt: "Diagnose failed PQ TLS handshake after -groups offer; suggest server-side changes.",
    },
  },
  {
    id: "tls-pq-probe-inconclusive",
    ref: {
      summary: "PQ TLS offer probe inconclusive",
      steps: ["Retry with openssl s_client from CI", "Capture PCAP if allowed"],
      agent_prompt: "Explain inconclusive PQ TLS probe and give retest commands.",
    },
  },
  {
    id: "ssh-probe-inconclusive",
    ref: {
      summary: "SSH KEX probe inconclusive",
      steps: ["Verify port 22 reachability", "Ensure ssh client installed in scanner environment"],
      agent_prompt: "Diagnose SSH probe failure and suggest manual ssh -vvv KEX check.",
    },
  },
  {
    id: "jwks-probe-inconclusive",
    ref: {
      summary: "JWKS / OIDC discovery probe inconclusive",
      steps: ["Verify JWKS URL and TLS", "Check OIDC discovery document"],
      agent_prompt: "Fix JWKS URL or discovery issues and list expected algorithms.",
    },
  },
  {
    id: "ast.jvm-crypto-getinstance",
    ref: {
      summary: "Dynamic JCA getInstance — algorithm not pinned",
      steps: ["Replace variable algorithm with SHA-384 / AES-GCM / ML-DSA constants", "Re-run scan"],
      agent_prompt: "Pin Java javax.crypto algorithms; eliminate dynamic getInstance strings.",
    },
  },
  {
    id: "ast.js-crypto-dynamic",
    ref: {
      summary: "Dynamic Node/WebCrypto algorithm selection",
      steps: ["Pin createHash/createHmac/subtle.digest to SHA-384 or PQC names", "Re-run scan"],
      agent_prompt: "Fix dynamic crypto API usage in JS/TS; use explicit algorithm constants.",
    },
  },
  {
    id: "ast.go-crypto-dynamic",
    ref: {
      summary: "Dynamic Go crypto.Hash / hash selection",
      steps: ["Pin crypto.SHA384 or explicit cipher suites", "Re-run scan"],
      agent_prompt: "Remediate dynamic hash/suite selection in Go crypto code.",
    },
  },
  {
    id: "ast.python-hashlib-dynamic",
    ref: {
      summary: "Dynamic hashlib/hmac algorithm name",
      steps: ["Pin sha384 or PQC module calls", "Re-run scan"],
      agent_prompt: "Replace variable hashlib.new/hmac.new names with constants.",
    },
  },
  {
    id: "ast.csharp-crypto-create-dynamic",
    ref: {
      summary: "Dynamic .NET HashAlgorithm.Create",
      steps: ["Use typed SHA384 / AES-GCM instead of Create(string)", "Re-run scan"],
      agent_prompt: "Pin .NET crypto algorithm factory calls.",
    },
  },
];

function stacksForCategory(category: string): PlaybookStackHints | undefined {
  switch (category) {
    case "tls":
      return {
        nginx: "Review ssl_protocols and ssl_ciphers",
        apache: "Review SSLProtocol and SSLCipherSuite",
        envoy: "Review transport_socket tls_params",
        caddy: "Review tls / protocols blocks",
        alb: "Upgrade ELB/CloudFront security policy",
        go: "crypto/tls Config MinVersion and CipherSuites",
        java: "java.security jdk.tls.* and cipher suites",
      };
    case "ssh":
      return {
        nginx: "N/A — sshd_config KexAlgorithms / Ciphers",
        apache: "N/A — sshd_config",
        go: "golang.org/x/crypto/ssh Config",
      };
    case "jwt":
      return {
        go: "golang-jwt signing method migration",
        java: "jjwt / Nimbus JOSE algorithms",
      };
    case "crypto_lib":
      return {
        go: "crypto/tls and x/crypto upgrades",
        java: "BC-FIPS / JVM provider swaps",
        nginx: "openssl-linked binary rebuild",
        envoy: "BoringSSL / AWS-LC build flags",
      };
    case "config":
    case "cert":
    case "asymmetric_sig":
    case "asymmetric_kem":
      return {
        java: "KeyStore / jdk.tls and certificate tooling",
        alb: "ACM certificate reissue",
        go: "crypto/x509 and cert management",
      };
    default:
      return undefined;
  }
}

function isInventoryRule(rule: PolicyRule): boolean {
  return rule.id.startsWith("inv-") || rule.priority === "P5";
}

function humanSummary(rule: PolicyRule): string {
  const rec = rule.recommend.length ? rule.recommend.join("; ") : "organizational PQ baseline";
  if (isInventoryRule(rule)) {
    return `PQ inventory ${rule.id} (${rule.category}): ${rule.post_quantum}, NIST ${rule.nist_status}. No remediation.`;
  }
  return `Remediate ${rule.id} (${rule.category}): ${rule.post_quantum}, NIST ${rule.nist_status}. Prefer: ${rec}.`;
}

export function defaultPlaybookForRule(rule: PolicyRule): PlaybookRef {
  const stacks = stacksForCategory(rule.category);
  const rec = rule.recommend.length ? rule.recommend.join(", ") : "see policy recommend[]";
  if (isInventoryRule(rule)) {
    return {
      summary: humanSummary(rule),
      steps: [
        `List scan hits for inventory rule \`${rule.id}\``,
        "Keep in CBOM / PQ readiness inventory; monitor for regression to weaker algorithms",
        "Re-run scan after crypto changes to refresh inventory",
      ],
      ...(stacks ? { stacks } : {}),
      agent_prompt: `You are documenting PQ-compliant usage for inventory rule ${rule.id}. Summarize where it appears; do not suggest removal unless policy regresses.`,
    };
  }
  return {
    summary: humanSummary(rule),
    steps: [
      `Find all scan hits for rule \`${rule.id}\``,
      `Apply remediation: ${rec}`,
      "Re-run yang-pqc scan and confirm finding count drops",
    ],
    ...(stacks ? { stacks } : {}),
    agent_prompt: `You are remediating PQ policy rule ${rule.id}. For each hit, propose a minimal safe change, mention ${rec}, and note test/rollback steps.`,
  };
}

export function syntheticPlaybookRuleIds(): string[] {
  return SYNTHETIC_PROBE_RULES.map((s) => s.id);
}

export function syntheticPlaybookEntries(): Record<string, PlaybookRef> {
  const out: Record<string, PlaybookRef> = {};
  for (const s of SYNTHETIC_PROBE_RULES) out[s.id] = s.ref;
  return out;
}

export function mergePlaybookCatalog(
  rules: PolicyRule[],
  existing: Record<string, PlaybookRef>,
): Record<string, PlaybookRef> {
  const out: Record<string, PlaybookRef> = { ...syntheticPlaybookEntries() };
  for (const rule of rules) {
    out[rule.id] = existing[rule.id] ?? defaultPlaybookForRule(rule);
  }
  const sorted: Record<string, PlaybookRef> = {};
  for (const id of Object.keys(out).sort((a, b) => a.localeCompare(b))) {
    sorted[id] = out[id]!;
  }
  return sorted;
}