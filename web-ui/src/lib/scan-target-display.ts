import type { ScanTarget } from "@/lib/api";

/** Path string for UI, or null when the field should be hidden. */
export function scanTargetPathForDisplay(target: ScanTarget | null | undefined): string | null {
  if (!target) return null;
  const path = target.path?.trim();
  if (!path) return null;
  const url = target.url?.trim();
  if (url && (path === "." || path === "./")) return null;
  return path;
}

/** URL string for UI, or null when the field should be hidden. */
export function scanTargetUrlForDisplay(target: ScanTarget | null | undefined): string | null {
  if (!target) return null;
  const url = target.url?.trim();
  return url || null;
}