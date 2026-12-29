import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import type { SourceScope } from "../types.js";
import type { YangPqcScanConfig } from "./source-scope.js";

/** Repo-local path scope overrides (see INTEGRATION.md). */
export const YANG_PQC_SCAN_CONFIG_FILE = ".yang-pqc.json";

export function loadYangPqcScanConfig(scanRoot: string): YangPqcScanConfig | undefined {
  const path = join(scanRoot, YANG_PQC_SCAN_CONFIG_FILE);
  if (!existsSync(path)) return undefined;
  try {
    const doc = JSON.parse(readFileSync(path, "utf8")) as YangPqcScanConfig;
    if (doc.pathLabels) {
      const cleaned: Record<string, SourceScope> = {};
      for (const [k, v] of Object.entries(doc.pathLabels)) {
        if (v === "source" || v === "test" || v === "vendored" || v === "dependency") {
          cleaned[k.replace(/\\/g, "/")] = v;
        }
      }
      doc.pathLabels = cleaned;
    }
    return doc;
  } catch {
    return undefined;
  }
}