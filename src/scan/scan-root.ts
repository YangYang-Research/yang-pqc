import { isAbsolute, relative, resolve } from "node:path";

export function resolveScanRoot(scanRoot: string): string {
  return resolve(scanRoot);
}

/** True when `absPath` is the scan root or a path under it (no `..` escape). */
export function isWithinScanRoot(scanRoot: string, absPath: string): boolean {
  const root = resolveScanRoot(scanRoot);
  const abs = resolve(absPath);
  if (abs === root) return true;
  const rel = relative(root, abs);
  if (!rel || rel.startsWith("..") || isAbsolute(rel)) return false;
  return !rel.split(/[/\\]/).includes("..");
}

/** Repo-relative path, or null if outside scan root. */
export function toRelativeUnderScanRoot(scanRoot: string, absPath: string): string | null {
  const root = resolveScanRoot(scanRoot);
  const abs = resolve(absPath);
  const rel = relative(root, abs).replaceAll("\\", "/");
  if (!rel || rel.startsWith("..") || rel.includes("/../")) return null;
  return rel;
}

/** Absolute path for live progress; never shows `../` outside the declared scan root. */
export function displayPathUnderScanRoot(scanRoot: string, relativeOrAbs: string): string {
  const root = resolveScanRoot(scanRoot).replaceAll("\\", "/");
  const raw = relativeOrAbs.replaceAll("\\", "/").trim();
  if (!raw) return root;

  let rel: string | null;
  if (raw.startsWith("/") || /^[A-Za-z]:\//.test(raw)) {
    rel = toRelativeUnderScanRoot(scanRoot, raw);
  } else if (raw.startsWith("..")) {
    rel = null;
  } else {
    rel = raw.replace(/^\/+/, "");
    if (rel.includes("/../") || rel.startsWith("../")) rel = null;
  }

  if (!rel) return root;
  return `${root}/${rel}`;
}

/** Repo-relative path for findings tables (no scan-root prefix). */
export function formatLocationUnderScanRoot(scanRoot: string, relativeOrAbs: string): string {
  const raw = relativeOrAbs.replaceAll("\\", "/").trim();
  if (!raw) return ".";

  if (raw.startsWith("/") || /^[A-Za-z]:\//.test(raw)) {
    const rel = toRelativeUnderScanRoot(scanRoot, raw);
    if (rel) return rel;
    const base = raw.split("/").filter(Boolean).pop();
    return base ?? raw;
  }
  if (raw.startsWith("..")) return raw;
  return raw.replace(/^\/+/, "");
}