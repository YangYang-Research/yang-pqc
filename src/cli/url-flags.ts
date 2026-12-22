import type { CliFlagValue } from "./exclude-flags.js";

export function collectScanUrls(flags: Map<string, CliFlagValue>): string[] {
  const raw = flags.get("url");
  if (raw === undefined || raw === true) return [];
  const list = (Array.isArray(raw) ? raw : [raw]).filter((v): v is string => typeof v === "string");
  return list.map((s) => s.trim()).filter(Boolean);
}