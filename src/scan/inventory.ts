import { relative, resolve } from "node:path";
import { buildExcludeMatcher, excludeDirNames } from "./exclude-match.js";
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
  docPaths: string[];
}

/** Single parallel directory traversal; route each file to downstream scanners. */
export async function buildScanInventory(
  scanRoot: string,
  maxDepth?: number,
  onPath?: ScanPathProgress,
  excludeGlobs: string[] = [],
): Promise<ScanInventory> {
  const absRoot = resolve(scanRoot);
  const isExcluded = buildExcludeMatcher(excludeGlobs);
  const extraSkipDirs = excludeDirNames(excludeGlobs);
  const files: InventoriedFile[] = [];
  const codePaths: string[] = [];
  const configPaths: string[] = [];
  const keyPaths: string[] = [];
  const depManifestPaths: string[] = [];
  const docPaths: string[] = [];

  await walkFilesParallel(
    absRoot,
    ({ absPath, name }) => {
      if (!isWithinScanRoot(absRoot, absPath)) return false;
      if (absPath.replaceAll("\\", "/").split("/").includes("node_modules")) return false;
      const relFile = relative(absRoot, absPath).replaceAll("\\", "/");
      if (isExcluded(relFile)) return false;
      const routes = routesForFileName(name);
      if (!routes.length) return false;
      files.push({ absPath, name, routes });
      if (routes.includes("code")) codePaths.push(absPath);
      if (routes.includes("config")) configPaths.push(absPath);
      if (routes.includes("key")) keyPaths.push(absPath);
      if (routes.includes("dep_manifest")) depManifestPaths.push(absPath);
      if (routes.includes("doc")) docPaths.push(absPath);
      return true;
    },
    {
      maxDepth,
      onPath,
      pruneDir: ({ relDir, dirName }) =>
        extraSkipDirs.has(dirName) || isExcluded(relDir) || isExcluded(`${relDir}/`),
    },
  );

  return {
    scanRoot: absRoot,
    files: files.sort((a, b) => a.absPath.localeCompare(b.absPath)),
    codePaths,
    configPaths,
    keyPaths,
    depManifestPaths,
    docPaths,
  };
}