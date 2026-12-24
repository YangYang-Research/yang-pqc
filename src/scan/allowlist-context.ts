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
  incidental_hash_name: (ctx) => {
    const line = ctx.line.trim();
    const t = `${ctx.line}\n${ctx.snippet}`;
    if (/^(SHA-?1|SHA-?256|MD5)\s*=\s*[0-9A-Fa-f:]{20,}$/i.test(line)) return true;
    if (
      /\b[\w.-]*CA\s+SHA-256\b/i.test(t) &&
      !/getInstance|createHash|MessageDigest|Mac\.getInstance/i.test(t) &&
      !/SHA-?256/i.test(t.replace(/\b[\w.-]*CA\s+SHA-256\b/gi, ""))
    ) {
      return true;
    }
    if (/SHA-?256\s+not available/i.test(t) && !/getInstance|createHash|MessageDigest/i.test(t)) {
      return true;
    }
    return false;
  },
  content_hash_only: (ctx) => {
    const t = `${ctx.line}\n${ctx.snippet}`;
    if (
      !/createHash\s*\(\s*['"]sha-?256|subtle\.digest\s*\(\s*['"]SHA-256|hashlib\.sha256\s*\(|sha256\.Sum256\s*\(|SHA256\.HashData\s*\(|hash\(\s*['"]sha256['"]|\.sha256\s*\(|read_bytes\s*\(\s*\)|digest\(\)|hexdigest\s*\(/i.test(
        t,
      )
    )
      return false;
    if (/password|passphrase|secret|api[_-]?key|hmac|pbkdf|sign(ing)?|mac|token/i.test(t)) return false;
    return /update\s*\(|byteLength|\.body|file|content|icon|persist:|sha256:|checksum|integrity|artifact|read_bytes|hexdigest|OCR|cache key|cask/i.test(
      t,
    );
  },
  registry_content_digest: (ctx) => {
    const t = `${ctx.line}\n${ctx.snippet}`;
    if (/sha256:[0-9a-f]{8,}/i.test(t)) return true;
    if (/blobs\/sha256|manifest.*digest|docker\.io\/v2\/.*\/blobs/i.test(t)) return true;
    if (/HashAlgorithmName\.SHA256|_sha256Offset|multipart.*md5|composite.*md5|MD5\.HashData/i.test(t)) return true;
    if (/fmt\.Sprintf\s*\(\s*["']sha256:/i.test(t)) return true;
    return false;
  },
  extractor_protocol_hash: (ctx) => {
    const p = ctx.path.replace(/\\/g, "/");
    const t = `${ctx.line}\n${ctx.snippet}`;
    if (/\/(extractor|extractors)\//.test(p) || /_extractor\.py$/i.test(p)) {
      if (
        /\b(md5|sha-?1|MD5|SHA-?1)\b|hashlib\.(md5|sha1)|hashes\.(MD5|SHA1)|md5\.New\s*\(|sha1\.New\s*\(/i.test(
          t,
        )
      ) {
        return true;
      }
    }
    if (/sidhash|SAPISID|_download_webpage|player_hash|#EXT-X-KEY/i.test(t)) return true;
    return false;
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