import type { ScanResult } from "./types.js";

export function diffScanResults(oldR: ScanResult, newR: ScanResult): {
  added: string[];
  removed: string[];
} {
  const oldSet = new Set(oldR.findings.map((f) => f.fingerprint));
  const newSet = new Set(newR.findings.map((f) => f.fingerprint));
  const added = newR.findings.filter((f) => !oldSet.has(f.fingerprint)).map((f) => f.id);
  const removed = oldR.findings.filter((f) => !newSet.has(f.fingerprint)).map((f) => f.id);
  return { added, removed };
}