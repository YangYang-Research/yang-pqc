import { mkdirSync } from "node:fs";
import { join } from "node:path";

export const YANG_PQC_RESULT_DIR = "yang-pqc-result";

function stampForFilename(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

export function yangPqcResultDir(cwd = process.cwd()): string {
  return join(cwd, YANG_PQC_RESULT_DIR);
}

/** Parent dir for `-g/--git` checkouts (`…/yang-pqc-result/git-cache/`). */
export function yangPqcGitCacheDir(cwd = process.cwd()): string {
  return join(yangPqcResultDir(cwd), "git-cache");
}

/** Shown in scan banner Path for `-g/--git`. */
export const GIT_SCAN_BANNER_PATH = `/${YANG_PQC_RESULT_DIR}/git-cache`;

/** Ensure `yang-pqc-result/` exists under cwd; returns that directory path. */
export function ensureYangPqcResultDir(cwd = process.cwd()): string {
  const dir = yangPqcResultDir(cwd);
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** `yang-pqc-result/ypqc-YYYYMMDD-HHMMSS.json` under the process working directory. */
export function ypqcAutoReportPath(at = new Date(), cwd = process.cwd()): string {
  return join(yangPqcResultDir(cwd), `ypqc-${stampForFilename(at)}.json`);
}