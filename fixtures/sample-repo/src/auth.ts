import { createHash } from "node:crypto";
import { SignJWT } from "jose";

// PKCE allowlist pattern in comments: code_challenge S256 uses SHA-256 per RFC 7636

export async function badJwt(key: Uint8Array) {
  return new SignJWT({ sub: "u" }).setProtectedHeader({ alg: "HS256" }).sign(key);
}

export function legacyHash(secret: string) {
  return createHash("sha256").update(secret).digest("hex");
}

export async function goodJwt(key: Uint8Array) {
  return new SignJWT({ sub: "u" }).setProtectedHeader({ alg: "HS384" }).sign(key);
}