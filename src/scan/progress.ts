import type { ScanReporter } from "../types.js";

/** Relative path under scan root; reporter renders one absolute live line on stderr. */
export type ScanPathProgress = (relativePath: string) => void;

/** Wired into all scan phases (discovery, source-code, config, ast, key-material, secret-material, dependencies). */
export function bindReporterProgress(reporter?: ScanReporter): ScanPathProgress | undefined {
  if (!reporter) return undefined;
  return (relativePath) => reporter.progress(relativePath);
}