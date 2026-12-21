export const DEFAULT_SCAN_MAX_DEPTH = 10;
export const MAX_SCAN_MAX_DEPTH = 20;

export function parseScanMaxDepth(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === "") return DEFAULT_SCAN_MAX_DEPTH;
  const n = Number(raw.trim());
  if (!Number.isInteger(n) || n < 1 || n > MAX_SCAN_MAX_DEPTH) {
    throw new Error(`--max-depth must be an integer from 1 to ${MAX_SCAN_MAX_DEPTH}`);
  }
  return n;
}

export function resolveScanMaxDepth(value?: number): number {
  return value ?? DEFAULT_SCAN_MAX_DEPTH;
}