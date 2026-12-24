/** Rules that match broad RSA/EC identifiers — require crypto usage, not type names alone. */
export const CLASSICAL_PK_RULE_IDS = new Set([
  "cnsa-classical-pk",
  "nist-rsa-any",
  "bsi-classical-rsa-only",
  "nist8547-rsa-pk",
  "eu-classical-pki",
]);

const CRYPTO_USAGE =
  /Sign(?:ature)?|Verify|PrivateKey|PublicKey|ParseCertificate|x509\.|X509|tls\.Config|TLSClientConfig|CipherSuite|GenerateKey|LoadX509|JWKS|jsonwebtoken|\bjwt\.|Encrypt|Decrypt|CreateSignature|RSA_PKCS|RSA-OAEP|RSA_OAEP|OAEP|PKCS1|BEGIN (RSA |EC )?PRIVATE|BEGIN CERTIFICATE|pem\.Decode|NewCertPool|AppendCertsFromPEM|SignPKCS|VerifyPKCS|crypto\/rsa|crypto\/x509|Certificate\(/i;

const CURVE_USAGE = /ECDH|ECDHE|ECDsa|elliptic|Cipher|TLS|KEX|GenerateKey|PrivateKey|PublicKey|Sign|Verify|x509/i;

export function canonicalScanRuleId(ruleId: string): string {
  return ruleId.startsWith("ast.") ? ruleId.slice(4) : ruleId;
}

export function isClassicalPkInventoryRule(ruleId: string): boolean {
  return CLASSICAL_PK_RULE_IDS.has(canonicalScanRuleId(ruleId));
}

/** Skip AST/rg hits that only mention RSA/P-256 in identifiers without crypto operations. */
export function hasClassicalPkCryptoUsage(text: string): boolean {
  const t = text;
  if (CRYPTO_USAGE.test(t)) return true;
  if (/\bRSA\b/.test(t) && /OAEP|PKCS|Encrypt|Decrypt|Sign|Verify|PrivateKey|x509/i.test(t)) return true;
  if (/rsaEncryption/i.test(t)) return true;
  if (/\bP-256\b|prime256v1|secp256r1/.test(t) && CURVE_USAGE.test(t)) return true;
  if (/^\s*import\s+/.test(t.trim()) && !/Sign|Verify|PrivateKey|x509|tls/i.test(t)) return false;
  if (/^\s*(type|struct|interface|enum|class)\s+\w*RSA\w*/i.test(t.trim())) return false;
  if (/\bRSA[A-Z]\w*/.test(t) && !CRYPTO_USAGE.test(t)) return false;
  return false;
}