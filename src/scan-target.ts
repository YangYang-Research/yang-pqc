import { basename } from "node:path";

export interface ScanTarget {
  path: string | null;
  url: string | null;
}

export function emptyScanTarget(): ScanTarget {
  return { path: null, url: null };
}

/** Filesystem root for relative finding paths; falls back to cwd when probe-only. */
export function scanFilesystemRoot(target: ScanTarget, cwd = process.cwd()): string {
  const p = target.path?.trim();
  return p || cwd;
}

export function defaultScanDisplayName(target: ScanTarget): string {
  const path = target.path?.trim();
  if (path) return basename(path) || path;
  const url = target.url?.trim();
  if (url) {
    const first = url.split(",")[0]!.trim();
    if (/^~/.test(first)) return first;
    try {
      const href = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(first) ? first : `https://${first}`;
      return new URL(href).hostname || first;
    } catch {
      return first.slice(0, 80);
    }
  }
  return "scan";
}

/** CBOM `target` object (schema_version 2). */
export function normalizeScanTarget(value: unknown): ScanTarget {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    const o = value as Record<string, unknown>;
    const path =
      o.path === null || o.path === undefined
        ? null
        : typeof o.path === "string"
          ? o.path
          : null;
    const url =
      o.url === null || o.url === undefined
        ? null
        : typeof o.url === "string"
          ? o.url
          : null;
    if (path !== null || url !== null) {
      return { path, url };
    }
  }
  return emptyScanTarget();
}

export function scanTargetJson(target: ScanTarget): string {
  return JSON.stringify(target);
}

export function parseScanTargetJson(raw: string | null | undefined): ScanTarget {
  if (!raw?.trim()) return emptyScanTarget();
  try {
    return normalizeScanTarget(JSON.parse(raw));
  } catch {
    return emptyScanTarget();
  }
}

function normalizePathIdentity(path: string): string {
  let p = path.trim().replace(/\\/g, "/");
  const absolute = p.startsWith("/");
  const parts: string[] = [];
  for (const seg of p.split("/")) {
    if (seg === "" || seg === ".") continue;
    if (seg === "..") {
      parts.pop();
      continue;
    }
    parts.push(seg);
  }
  const joined = parts.join("/");
  if (absolute) return joined ? `/${joined}` : "/";
  return joined || ".";
}

function normalizeUrlIdentity(url: string): string {
  const first = url.split(",")[0]!.trim();
  if (!first) return "";
  try {
    const href = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(first) ? first : `https://${first}`;
    const u = new URL(href);
    const path = u.pathname.replace(/\/+$/, "") || "";
    return `${u.protocol}//${u.host.toLowerCase()}${path}`;
  } catch {
    return first.toLowerCase();
  }
}

/** Stable key for “same source” checks across re-imports (path/url only). */
export function scanTargetIdentityKey(target: ScanTarget): string {
  const t = normalizeScanTarget(target);
  const path = t.path?.trim() ? normalizePathIdentity(t.path.trim()) : null;
  const url = t.url?.trim() ? normalizeUrlIdentity(t.url.trim()) : null;
  return JSON.stringify({ path, url });
}

export function scanTargetsSame(a: ScanTarget, b: ScanTarget): boolean {
  if (scanTargetIdentityKey(a) === scanTargetIdentityKey(b)) return true;
  const ta = normalizeScanTarget(a);
  const tb = normalizeScanTarget(b);
  if (ta.url?.trim() && tb.url?.trim()) {
    return normalizeUrlIdentity(ta.url) === normalizeUrlIdentity(tb.url);
  }
  const pa = ta.path?.trim();
  const pb = tb.path?.trim();
  if (pa && pb && !ta.url?.trim() && !tb.url?.trim()) {
    const ba = basename(normalizePathIdentity(pa));
    const bb = basename(normalizePathIdentity(pb));
    if (ba && bb && ba !== "." && ba === bb) return true;
  }
  return false;
}