import type { CbomFinding, SourceScope } from "../types.js";

export interface YangPqcScanConfig {
  version?: number;
  pathLabels?: Record<string, SourceScope>;
}

const TEST_SEG = /(?:^|\/)(?:test|tests|__tests__|spec|mocks?|fixtures?)(?:\/|$)/i;
const VENDORED_SEG = /(?:^|\/)(?:node_modules|vendor|third_party|third-party|deps\/vendor)(?:\/|$)/i;

export function classifyPathScope(relPath: string, config?: YangPqcScanConfig): SourceScope {
  const norm = relPath.replace(/\\/g, "/");
  if (config?.pathLabels) {
    for (const [prefix, scope] of Object.entries(config.pathLabels)) {
      if (norm === prefix || norm.startsWith(`${prefix}/`)) return scope;
    }
  }
  if (VENDORED_SEG.test(norm)) return "vendored";
  if (TEST_SEG.test(norm)) return "test";
  return "source";
}

export function scopeForFinding(f: CbomFinding, config?: YangPqcScanConfig): SourceScope {
  if (f.source === "dependency") return "dependency";
  if (f.package) return "dependency";
  const path = f.location.path;
  if (/^https?:\/\//i.test(path) || /^ssh:\/\//i.test(path)) return "source";
  return classifyPathScope(path, config);
}