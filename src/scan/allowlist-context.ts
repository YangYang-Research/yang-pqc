import type { PolicyRule } from "../types.js";

export interface AllowlistContext {
  path: string;
  line: string;
  snippet: string;
}

type Matcher = (ctx: AllowlistContext) => boolean;

const MATCHERS: Record<string, Matcher> = {
  rfc7636_pkce: (ctx) =>
    /code_verifier|codeVerifier|code_challenge|codeChallenge|PKCE|pkce|S256|oauth.*authorize/i.test(
      `${ctx.line}\n${ctx.snippet}`,
    ),
  rfc6238_totp: (ctx) =>
    /totp|TOTP|RFC\s*6238|authenticator.*(period|step)|otpauth:/i.test(`${ctx.line}\n${ctx.snippet}`),
  third_party_webhook: (ctx) =>
    /stripe|github.*signature|webhook.*(verify|secret)|x-hub-signature|svix/i.test(
      `${ctx.line}\n${ctx.snippet}`,
    ),
  hybrid_pq_present: (ctx) => {
    const t = `${ctx.line}\n${ctx.snippet}`;
    if (!/X25519|X448|ECDH|Ed25519|ed25519|curve25519/i.test(t)) return false;
    return /ML-?KEM|MLKEM|X25519MLKEM|hybrid\s+(KEM|kex)|envelope\s+v\d|PQ|post-quantum/i.test(t);
  },
  documentation_mention: (ctx) => {
    const line = ctx.line.trim();
    const t = `${ctx.line}\n${ctx.snippet}`;
    if (/^\s*(\/\/|\/\*|\*|#)/.test(line)) return true;
    if (/^\s*description:\s*/i.test(line)) return true;
    if (/\b(removed|deprecated|legacy|not used|do not use|migration path)\b/i.test(t) && /sha-?256/i.test(t))
      return true;
    if (/\bSHA-2\b|\bSHA-3\b|\bSHA-2 family\b/i.test(t)) return true;
    if (/\bSHA-1\b/i.test(t) && /\b(commit|git|fragment|digest|hexadecimal)\b/i.test(t)) return true;
    return false;
  },
  ml_dsa_product: (ctx) => /ML-DSA/i.test(`${ctx.line}\n${ctx.snippet}`),
  hybrid_envelope_field: (ctx) =>
    /x25519_|mlkem|ml-kem|envelope[-_ ]?v3|epk\b|spki_pem|X25519MLKEM/i.test(`${ctx.line}\n${ctx.snippet}`),
  ci_release_integrity: (ctx) =>
    /sha256sum|SHA256SUMS|Get-FileHash|HashData|Algorithm SHA256|release upload|artifact hash/i.test(
      `${ctx.line}\n${ctx.snippet}`,
    ),
  content_hash_only: (ctx) => {
    const t = `${ctx.line}\n${ctx.snippet}`;
    if (
      !/createHash\s*\(\s*['"]sha-?256|subtle\.digest\s*\(\s*['"]SHA-256|hashlib\.sha256\s*\(|sha256\.Sum256\s*\(|SHA256\.HashData\s*\(|hash\(\s*['"]sha256['"]/i.test(
        t,
      )
    )
      return false;
    if (/password|passphrase|secret|api[_-]?key|hmac|pbkdf|sign(ing)?|mac|token/i.test(t)) return false;
    return /update\s*\(|byteLength|\.body|file|content|icon|persist:|sha256:|checksum|integrity|artifact/i.test(
      t,
    );
  },
};

export function isAllowlistedMatch(rule: PolicyRule, ctx: AllowlistContext): boolean {
  const tags = rule.allowlist_tags;
  if (!tags?.length) return false;
  for (const tag of tags) {
    const fn = MATCHERS[tag];
    if (fn?.(ctx)) return true;
  }
  return false;
}