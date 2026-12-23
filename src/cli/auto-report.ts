import { mkdirSync } from "node:fs";
import { basename, isAbsolute, join, relative, resolve, sep } from "node:path";

export const YANG_PQC_WORKSPACE_DIR = "yang-pqc-workspace";

const CBOM_SUBDIR = "cbom";
const BASELINE_SUBDIR = "baseline";
const VERIFY_SUBDIR = "verify";
const GIT_CACHE_SUBDIR = "git-cache";
const CBOM_FILE_PREFIX = "ypqc-cbom-";
const BASELINE_FILE_PREFIX = "ypqc-cbom-baseline-";
const VERIFY_FILE_PREFIX = "ypqc-verify-";

function stampForFilename(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** Filesystem-safe segment for `ypqc-cbom-{target}-{datetime}.json`. */
export function slugifyReportTarget(raw: string): string {
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return s || "scan";
}

function hostnameFromTlsUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "url";
  try {
    const u = new URL(/^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    return u.hostname || trimmed;
  } catch {
    return trimmed;
  }
}

/** Target slug: git repo name, scan folder basename, or TLS host(s). */
export function reportTargetFromScanInput(input: {
  scanRootBasename?: string;
  gitRepoName?: string;
  tlsUrls?: string[];
}): string {
  if (input.gitRepoName?.trim()) {
    return slugifyReportTarget(input.gitRepoName);
  }
  if (input.scanRootBasename?.trim()) {
    return slugifyReportTarget(input.scanRootBasename);
  }
  const urls = (input.tlsUrls ?? []).map((u) => u.trim()).filter(Boolean);
  if (urls.length === 1) {
    return slugifyReportTarget(hostnameFromTlsUrl(urls[0]!));
  }
  if (urls.length > 1) {
    return slugifyReportTarget(
      urls
        .slice(0, 3)
        .map(hostnameFromTlsUrl)
        .join("_"),
    );
  }
  return "scan";
}

export function yangPqcWorkspaceDir(cwd = process.cwd()): string {
  return join(cwd, YANG_PQC_WORKSPACE_DIR);
}

export function yangPqcCbomDir(cwd = process.cwd()): string {
  return join(yangPqcWorkspaceDir(cwd), CBOM_SUBDIR);
}

export function yangPqcBaselineDir(cwd = process.cwd()): string {
  return join(yangPqcWorkspaceDir(cwd), BASELINE_SUBDIR);
}

export function yangPqcVerifyDir(cwd = process.cwd()): string {
  return join(yangPqcWorkspaceDir(cwd), VERIFY_SUBDIR);
}

/** `-g/--git` checkouts under `…/yang-pqc-workspace/git-cache/`. */
export function yangPqcGitCacheDir(cwd = process.cwd()): string {
  return join(yangPqcWorkspaceDir(cwd), GIT_CACHE_SUBDIR);
}

/** Shown in scan banner Path for `-g/--git`. */
export const GIT_SCAN_BANNER_PATH = `/${YANG_PQC_WORKSPACE_DIR}/${GIT_CACHE_SUBDIR}`;

/** Absolute `yang-pqc-workspace` path for banner Working folder line. */
export function bannerWorkspaceFolder(cwd = process.cwd()): string {
  return resolve(yangPqcWorkspaceDir(cwd));
}

/**
 * Paths under workspace → `/${YANG_PQC_WORKSPACE_DIR}/…`; otherwise absolute path.
 */
export function formatBannerWorkspaceRelativePath(filePath: string, cwd = process.cwd()): string {
  const absFile = resolve(filePath);
  const ws = resolve(yangPqcWorkspaceDir(cwd));
  const rel = relative(ws, absFile);
  if (rel !== "" && (rel.startsWith("..") || isAbsolute(rel))) {
    return absFile;
  }
  const posix = rel.split(sep).join("/");
  return `/${YANG_PQC_WORKSPACE_DIR}${posix ? `/${posix}` : ""}`;
}

/** Ensure workspace `cbom/`, `baseline/`, and `git-cache/` exist; returns workspace root. */
export function ensureYangPqcWorkspace(cwd = process.cwd()): string {
  const ws = yangPqcWorkspaceDir(cwd);
  mkdirSync(join(ws, CBOM_SUBDIR), { recursive: true });
  mkdirSync(join(ws, BASELINE_SUBDIR), { recursive: true });
  mkdirSync(join(ws, VERIFY_SUBDIR), { recursive: true });
  mkdirSync(join(ws, GIT_CACHE_SUBDIR), { recursive: true });
  return ws;
}

/** `…/yang-pqc-workspace/cbom/ypqc-cbom-{target}-YYYYMMDD-HHMMSS.json`. */
export function ypqcAutoReportPath(
  targetSlug: string,
  at = new Date(),
  cwd = process.cwd(),
): string {
  const slug = slugifyReportTarget(targetSlug);
  return join(yangPqcCbomDir(cwd), `${CBOM_FILE_PREFIX}${slug}-${stampForFilename(at)}.json`);
}

/** Default baseline path from a scan report: `…/baseline/ypqc-cbom-baseline-{suffix}.json`. */
export function ypqcAutoBaselinePathFromReport(reportPath: string, cwd = process.cwd()): string {
  const base = basename(reportPath, ".json");
  let suffix: string;
  if (base.startsWith(BASELINE_FILE_PREFIX)) {
    suffix = base.slice(BASELINE_FILE_PREFIX.length);
  } else if (base.startsWith(CBOM_FILE_PREFIX)) {
    suffix = base.slice(CBOM_FILE_PREFIX.length);
  } else if (base.startsWith("ypqc-")) {
    suffix = base.slice("ypqc-".length);
  } else {
    suffix = slugifyReportTarget(base);
  }
  return join(yangPqcBaselineDir(cwd), `${BASELINE_FILE_PREFIX}${suffix}.json`);
}

/** `…/yang-pqc-workspace/verify/ypqc-verify-{target}-YYYYMMDD-HHMMSS.json`. */
export function ypqcAutoVerifyReportPath(
  targetSlug: string,
  at = new Date(),
  cwd = process.cwd(),
): string {
  const slug = slugifyReportTarget(targetSlug);
  return join(yangPqcVerifyDir(cwd), `${VERIFY_FILE_PREFIX}${slug}-${stampForFilename(at)}.json`);
}