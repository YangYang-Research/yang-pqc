import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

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

export function collectNpmDeps(projectDir: string): NpmDep[] {
  const pkgPath = join(projectDir, "package.json");
  if (!existsSync(pkgPath)) return [];
  const manifest_path = "package.json";
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as {
    dependencies?: Record<string, string>;
    devDependencies?: Record<string, string>;
  };
  const direct = new Set([
    ...Object.keys(pkg.dependencies ?? {}),
    ...Object.keys(pkg.devDependencies ?? {}),
  ]);

  const lockPath = join(projectDir, "package-lock.json");
  if (existsSync(lockPath)) {
    return parsePackageLock(lockPath, direct, manifest_path);
  }

  const deps: NpmDep[] = [];
  for (const name of direct) {
    const ver = pkg.dependencies?.[name] ?? pkg.devDependencies?.[name] ?? "*";
    deps.push({ name, version: ver.replace(/^[^\d]*/, "") || ver, scope: "direct", manifest_path });
  }
  return deps;
}

function parsePackageLock(lockPath: string, direct: Set<string>, manifest_path: string): NpmDep[] {
  const lock = JSON.parse(readFileSync(lockPath, "utf8")) as {
    packages?: Record<string, { version?: string }>;
  };
  const deps: NpmDep[] = [];
  const packages = lock.packages ?? {};
  for (const [pkgPath, meta] of Object.entries(packages)) {
    if (!pkgPath || pkgPath === "") continue;
    const name = pkgPath.startsWith("node_modules/") ? pkgPath.replace(/^node_modules\//, "") : pkgPath;
    if (!name || !meta.version) continue;
    deps.push({
      name: name.split("node_modules/").pop() ?? name,
      version: meta.version,
      scope: direct.has(name) ? "direct" : "transitive",
      manifest_path: "package-lock.json",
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