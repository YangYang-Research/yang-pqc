/** PEM / live TLS peer cert → policy rule id (aligned with material.ts). */
export function classicalCertRuleIdForKey(
  keyType: string,
  bits?: number,
  namedCurve?: string,
): string | null {
  if (keyType !== "rsa" && keyType !== "ec") return null;
  if (keyType === "rsa" && bits !== undefined && bits <= 2048) return "pp26-rsa-2048";
  if (keyType === "ec" && namedCurve && /256|prime256/i.test(namedCurve)) {
    return "pp26-ecdsa-p256";
  }
  if (keyType === "rsa" || keyType === "ec") return "tls-x509-classical-key";
  return null;
}