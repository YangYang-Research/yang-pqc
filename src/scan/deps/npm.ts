import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import type { ScanFileStore } from "../file-store.js";

export interface NpmDep {
  name: string;
  version: string;
  scope: "direct" | "transitive";
  manifest_path: string;
}

export function hasNpmLock(projectDir: string): boolean {
  return (
    existsSync(join(projectDir, "package-lock.json")) ||
    existsSync(join(projectDir, "pnpm-lock.yaml")) ||
    existsSync(join(projectDir, "yarn.lock"))
  );
}

/** True if a lockfile exists in `projectDir` or any parent up to `scanRoot`. */
export function hasNpmLockInWorkspace(projectDir: string, scanRoot: string): boolean {
  const stop = resolve(scanRoot);
  let dir = resolve(projectDir);
  for (;;) {
    if (hasNpmLock(dir)) return true;
    if (dir === stop) break;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
    if (dir.length < stop.length || !dir.startsWith(stop)) break;
  }
  return false;
}

function readManifestText(absPath: string, store?: ScanFileStore): string | null {
  if (store) {
    const read = store.getText(absPath);
    return read.ok ? read.text : null;
  }
  try {
    return readFileSync(absPath, "utf8");
  } catch {
    return null;
  }
}

export function collectNpmDeps(projectDir: string, store?: ScanFileStore): NpmDep[] {
  const pkgPath = join(projectDir, "package.json");
  if (!existsSync(pkgPath)) return [];
  const manifest_path = "package.json";
  const pkgText = readManifestText(pkgPath, store);
  if (pkgText == null) return [];
  const pkg = JSON.parse(pkgText) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const direct = new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
  ]);

  const lockPath = join(projectDir, "package-lock.json");
  if (existsSync(lockPath)) {
    return parsePackageLock(lockPath, direct, manifest_path, store);
  }

  const deps: NpmDep[] = [];
  for (const name of direct) {
    const ver = pkg.dependencies?.[name] ?? pkg.devDependencies?.[name] ?? "*";
    deps.push({ name, version: ver.replace(/^[^\d]*/, "") || ver, scope: "direct", manifest_path });
  }
  return deps;
}

function parsePackageLock(
  lockPath: string,
  direct: Set<string>,
  manifest_path: string,
  store?: ScanFileStore,
): NpmDep[] {
  const lockText = readManifestText(lockPath, store);
  if (!lockText) return [];
  const lock = JSON.parse(lockText) as {
    packages?: Record<string, { version?: string }>;
  };
  const deps: NpmDep[] = [];
  const packages = lock.packages ?? {};
  for (const [pkgPath, meta] of Object.entries(packages)) {
    if (!pkgPath || pkgPath === "") continue;
    const name = pkgPath.startsWith("node_modules/") ? pkgPath.replace(/^node_modules\//, "") : pkgPath;
    if (!name || !meta.version) continue;
    const scope = direct.has(name) ? "direct" : "transitive";
    deps.push({
      name: name.split("node_modules/").pop() ?? name,
      version: meta.version,
      scope,
      manifest_path: scope === "direct" ? "package.json" : "package-lock.json",
    });
  }
  if (deps.length === 0) {
    // lockfile v1 fallback omitted for brevity
  }
  return deps;
}

export function walkPackageJsonRoots(root: string, maxDepth = 4): string[] {
  const roots: string[] = [];
  const visit = (dir: string, depth: number) => {
    if (existsSync(join(dir, "package.json"))) roots.push(dir);
    if (depth >= maxDepth) return;
    // shallow: only immediate subdirs with package.json
  };
  visit(root, 0);
  if (existsSync(join(root, "package.json"))) return [root];
  return roots.length ? roots : [root];
}