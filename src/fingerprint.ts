import { createHash } from "node:crypto";
import type { CbomFinding } from "./types.js";

function h384(parts: string[]): string {
  return createHash("sha384").update(parts.join("\0")).digest("hex");
}

export function findingFingerprint(f: Pick<CbomFinding, "rule_id" | "source" | "location" | "package"> & { match?: string }): string {
  if (f.source === "dependency" && f.package) {
    return h384([
      f.rule_id,
      f.package.ecosystem,
      f.package.name,
      f.package.version,
      f.location.path,
    ]);
  }
  const line = f.location.line ?? 0;
  const match = (f as { match?: string }).match?.replace(/\s+/g, " ").trim() ?? "";
  return h384([f.rule_id, f.location.path, String(line), match]);
}

export function findingId(fingerprint: string): string {
  return `sha384:${fingerprint}`;
}