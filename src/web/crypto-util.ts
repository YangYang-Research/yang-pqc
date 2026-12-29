import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from "node:crypto";

export function randomId(): string {
  return randomUUID();
}

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, 32);
  return `scrypt:${salt.toString("hex")}:${derived.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split(":");
  if (parts.length !== 3 || parts[0] !== "scrypt") return false;
  const salt = Buffer.from(parts[1]!, "hex");
  const expect = Buffer.from(parts[2]!, "hex");
  const derived = scryptSync(password, salt, 32);
  return timingSafeEqual(expect, derived);
}

export function sha384Hex(data: string): string {
  return createHash("sha384").update(data, "utf8").digest("hex");
}

export function generateApiKey(): { token: string; prefix: string; hash: string } {
  const body = randomBytes(24).toString("base64url");
  const token = `ypqc_${body}`;
  const prefix = token.slice(0, 12);
  const hash = sha384Hex(token);
  return { token, prefix, hash };
}

export function hashApiKey(token: string): string {
  return sha384Hex(token.trim());
}