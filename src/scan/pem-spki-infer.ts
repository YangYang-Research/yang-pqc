import { buildKeyProfile, type KeyProfile } from "./key-profile.js";

const OID_RSA = Buffer.from([0x06, 0x09, 0x2a, 0x86, 0x48, 0x86, 0xf7, 0x0d, 0x01, 0x01, 0x01]);
const OID_EC = Buffer.from([0x06, 0x07, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x02, 0x01]);
const OID_PRIME256V1 = Buffer.from([0x06, 0x08, 0x2a, 0x86, 0x48, 0xce, 0x3d, 0x03, 0x01, 0x07]);
const OID_SECP384R1 = Buffer.from([0x06, 0x05, 0x2b, 0x81, 0x04, 0x00, 0x22]);
const OID_ED25519 = Buffer.from([0x06, 0x03, 0x2b, 0x65, 0x70]);
const OID_X25519 = Buffer.from([0x06, 0x03, 0x2b, 0x65, 0x6e]);

function pemBodyToDer(pem: string): Buffer | null {
  const match = /-----BEGIN [^-]+-----([\s\S]*?)-----END/m.exec(pem);
  if (!match) return null;
  const b64 = match[1].replace(/\s+/g, "");
  if (!b64) return null;
  try {
    return Buffer.from(b64, "base64");
  } catch {
    return null;
  }
}

function derIncludes(der: Buffer, pattern: Buffer): boolean {
  return der.includes(pattern);
}

/** Estimate RSA modulus size from SubjectPublicKeyInfo DER when OpenSSL cannot parse the PEM. */
export function rsaModulusBitsFromSpkiDer(der: Buffer): number | undefined {
  for (let i = 0; i + 4 < der.length; i++) {
    if (der[i] !== 0x02) continue;
    let len = der[i + 1]!;
    let offset = i + 2;
    if (len & 0x80) {
      const nbytes = len & 0x7f;
      if (nbytes > 2 || offset + nbytes > der.length) continue;
      len = 0;
      for (let j = 0; j < nbytes; j++) len = (len << 8) | der[offset + j]!;
      offset += nbytes;
    }
    if (len < 64 || len > 1024) continue;
    let valueLen = len;
    if (der[offset] === 0x00) {
      offset++;
      valueLen--;
    }
    if (valueLen >= 64) return valueLen * 8;
  }
  return undefined;
}

function profileFromPemHeader(headerLabel: string, pemBlock: string): KeyProfile | null {
  const h = headerLabel.toUpperCase();
  if (h.includes("RSA")) {
    return buildKeyProfile({ keyType: "rsa", pemLabel: headerLabel, textContext: pemBlock });
  }
  if (/\bEC\b|ECDSA|EC PUBLIC|EC PRIVATE/.test(h)) {
    return buildKeyProfile({ keyType: "ec", pemLabel: headerLabel, textContext: pemBlock });
  }
  if (h.includes("ED25519")) {
    return buildKeyProfile({ keyType: "ed25519", pemLabel: headerLabel, textContext: pemBlock });
  }
  if (h.includes("X25519")) {
    return buildKeyProfile({ keyType: "x25519", pemLabel: headerLabel, textContext: pemBlock });
  }
  if (h.includes("DSA")) {
    return buildKeyProfile({ keyType: "dsa", pemLabel: headerLabel, textContext: pemBlock });
  }
  return null;
}

/** Infer crypto family (and size when DER allows) from PEM when Node cannot import the key. */
export function inferKeyProfileFromPem(pemBlock: string, headerLabel: string): KeyProfile | null {
  const fromHeader = profileFromPemHeader(headerLabel, pemBlock);
  if (fromHeader && fromHeader.kind !== "unknown") return fromHeader;

  const pq = buildKeyProfile({ textContext: pemBlock });
  if (pq.grade === "pq_ready") return pq;

  const der = pemBodyToDer(pemBlock);
  if (!der) return null;

  if (derIncludes(der, OID_ED25519)) {
    return buildKeyProfile({ keyType: "ed25519", textContext: pemBlock });
  }
  if (derIncludes(der, OID_X25519)) {
    return buildKeyProfile({ keyType: "x25519", textContext: pemBlock });
  }
  if (derIncludes(der, OID_EC)) {
    let namedCurve: string | undefined;
    if (derIncludes(der, OID_PRIME256V1)) namedCurve = "prime256v1";
    else if (derIncludes(der, OID_SECP384R1)) namedCurve = "secp384r1";
    return buildKeyProfile({ keyType: "ec", namedCurve, textContext: pemBlock });
  }
  if (derIncludes(der, OID_RSA)) {
    const bits = rsaModulusBitsFromSpkiDer(der);
    return buildKeyProfile({ keyType: "rsa", bits, textContext: pemBlock });
  }

  return null;
}

export function algorithmLabelForPem(pemBlock: string, headerLabel: string): string {
  return (
    inferKeyProfileFromPem(pemBlock, headerLabel)?.label ??
    buildKeyProfile({ pemLabel: headerLabel, textContext: pemBlock }).label
  );
}