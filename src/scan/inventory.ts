import { resolve } from "node:path";
import { isWithinScanRoot } from "./scan-root.js";
import { walkFilesParallel } from "./walk.js";
import { routesForFileName, type FileRoute } from "./routes.js";
import type { ScanPathProgress } from "./progress.js";

export type { FileRoute };

export interface InventoriedFile {
  absPath: string;
  name: string;
  routes: FileRoute[];
}

export interface ScanInventory {
  scanRoot: string;
  files: InventoriedFile[];
  codePaths: string[];
  configPaths: string[];
  keyPaths: string[];
  depManifestPaths: string[];
}

/** Single parallel directory traversal; route each file to downstream scanners. */
export async function buildScanInventory(
  scanRoot: string,
  maxDepth?: number,
  onPath?: ScanPathProgress,
): Promise<ScanInventory> {
  const absRoot = resolve(scanRoot);
  const files: InventoriedFile[] = [];
  const codePaths: string[] = [];
  const configPaths: string[] = [];
  const keyPaths: string[] = [];
  const depManifestPaths: string[] = [];

  await walkFilesParallel(
    absRoot,
    ({ absPath, name }) => {
      if (!isWithinScanRoot(absRoot, absPath)) return false;
      if (absPath.replaceAll("\\", "/").split("/").includes("node_modules")) return false;
      const routes = routesForFileName(name);
      if (!routes.length) return false;
      files.push({ absPath, name, routes });
      if (routes.includes("code")) codePaths.push(absPath);
      if (routes.includes("config")) configPaths.push(absPath);
      if (routes.includes("key")) keyPaths.push(absPath);
      if (routes.includes("dep_manifest")) depManifestPaths.push(absPath);
      return true;
    },
    { maxDepth, onPath },
  );

  return {
    scanRoot: absRoot,
    files: files.sort((a, b) => a.absPath.localeCompare(b.absPath)),
    codePaths,
    configPaths,
    keyPaths,
    depManifestPaths,
  };
}