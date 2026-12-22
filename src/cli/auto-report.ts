import { mkdirSync } from "node:fs";
import { join } from "node:path";

export const YANG_PQC_WORKSPACE_DIR = "yang-pqc-workspace";

const RESULTS_SUBDIR = "results";
const GIT_CACHE_SUBDIR = "git-cache";

function stampForFilename(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export function yangPqcWorkspaceDir(cwd = process.cwd()): string {
  return join(cwd, YANG_PQC_WORKSPACE_DIR);
}

export function yangPqcResultsDir(cwd = process.cwd()): string {
  return join(yangPqcWorkspaceDir(cwd), RESULTS_SUBDIR);
}

/** `-g/--git` checkouts under `…/yang-pqc-workspace/git-cache/`. */
export function yangPqcGitCacheDir(cwd = process.cwd()): string {
  return join(yangPqcWorkspaceDir(cwd), GIT_CACHE_SUBDIR);
}

/** Shown in scan banner Path for `-g/--git`. */
export const GIT_SCAN_BANNER_PATH = `/${YANG_PQC_WORKSPACE_DIR}/${GIT_CACHE_SUBDIR}`;

/** Banner Working folder line. */
export const WORKSPACE_BANNER_PATH = `/${YANG_PQC_WORKSPACE_DIR}`;

/** Ensure workspace `results/` and `git-cache/` exist; returns workspace root. */
export function ensureYangPqcWorkspace(cwd = process.cwd()): string {
  const ws = yangPqcWorkspaceDir(cwd);
  mkdirSync(join(ws, RESULTS_SUBDIR), { recursive: true });
  mkdirSync(join(ws, GIT_CACHE_SUBDIR), { recursive: true });
  return ws;
}

/** `…/yang-pqc-workspace/results/ypqc-YYYYMMDD-HHMMSS.json`. */
export function ypqcAutoReportPath(at = new Date(), cwd = process.cwd()): string {
  return join(yangPqcResultsDir(cwd), `ypqc-${stampForFilename(at)}.json`);
}