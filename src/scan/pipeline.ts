import { relative } from "node:path";
import { loadDependencyCatalog, loadPolicyPack } from "../policy/load.js";
import type { CbomFinding } from "../types.js";
import { buildPatternIndex } from "./pattern-index.js";
import type { ScanInventory } from "./inventory.js";
import type { ScanFileStore } from "./file-store.js";
import type { ScanContentCache } from "./content-cache.js";
import type { ScanPathProgress } from "./progress.js";
import { scanConfigAtFile } from "./config.js";
import { scanKeyAtFile } from "./material.js";
import { scanDepManifestAtFile } from "./deps.js";

export interface FileScanBuckets {
  config: CbomFinding[];
  keys: CbomFinding[];
  deps: CbomFinding[];
}

function needsNodeRead(routes: ScanInventory["files"][number]["routes"]): boolean {
  return routes.some((r) => r === "config" || r === "key" || r === "dep_manifest");
}

/** One pass over inventoried files: read once, dispatch scanners by route. */
export async function scanInventoriedFiles(
  inventory: ScanInventory,
  packId: string,
  store: ScanFileStore,
  cache?: ScanContentCache,
  onPath?: ScanPathProgress,
): Promise<FileScanBuckets> {
  const absRoot = inventory.scanRoot;
  const { rules } = loadPolicyPack(packId);
  const { prefilterLiterals } = buildPatternIndex(rules);
  const catalog = loadDependencyCatalog();
  const config: CbomFinding[] = [];
  const keys: CbomFinding[] = [];
  const deps: CbomFinding[] = [];

  const targets = inventory.files.filter((f) => needsNodeRead(f.routes));
  await Promise.all(
    targets.map(async (file) => {
      const rel = relative(absRoot, file.absPath).replaceAll("\\", "/");
      onPath?.(rel);
      store.getBytes(file.absPath);
      if (file.routes.includes("config")) {
        config.push(...scanConfigAtFile(absRoot, file.absPath, rules, prefilterLiterals, store, cache));
      }
      if (file.routes.includes("key")) {
        keys.push(...scanKeyAtFile(absRoot, file.absPath, rules, store, cache));
      }
      if (file.routes.includes("dep_manifest")) {
        deps.push(...scanDepManifestAtFile(absRoot, file.absPath, store, catalog));
      }
    }),
  );

  return { config, keys, deps };
}