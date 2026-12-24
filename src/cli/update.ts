import { execSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { packageRoot } from "../paths.js";
import { printCliBanner } from "./banner.js";

const PACKAGE = "@yangyangxresearch/yang-pqc";

export function currentVersion(): string {
  const pkgPath = join(packageRoot(), "package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { version: string };
  return pkg.version;
}

/** File path from `import.meta.url`, including Windows `file:///C:/...` on any host. */
export function modulePathFromUrl(moduleUrl: string): string {
  if (!moduleUrl.startsWith("file:")) return moduleUrl;
  const pathname = decodeURIComponent(new URL(moduleUrl).pathname);
  return /^\/[A-Za-z]:\//.test(pathname) ? pathname.slice(1) : pathname;
}

function normalizeComparePath(p: string): string {
  let s = p.replace(/\\/g, "/").replace(/\/+$/, "");
  if (/^[A-Za-z]:\//.test(s)) s = s.toLowerCase();
  return s;
}

/** True when the running module lives under `npm root -g`. */
export function isGlobalNpmInstall(moduleUrl: string, globalRoot: string): boolean {
  const file = normalizeComparePath(modulePathFromUrl(moduleUrl));
  const root = normalizeComparePath(globalRoot);
  return Boolean(root) && (file === root || file.startsWith(`${root}/`));
}

export function runUpdate(tag: string, yes: boolean): number {
  printCliBanner("root");
  const isGlobal = (() => {
    try {
      const out = execSync(`npm root -g`, { encoding: "utf8" }).trim();
      return isGlobalNpmInstall(import.meta.url, out);
    } catch {
      return false;
    }
  })();

  const spec = `${PACKAGE}@${tag}`;
  const args = isGlobal
    ? ["install", "-g", spec]
    : ["install", "-D", spec];

  if (!yes && !process.stdin.isTTY) {
    console.error("Refusing update without --yes in non-interactive mode");
    return 1;
  }
  if (!yes && process.stdin.isTTY) {
    console.log(`Will run: npm ${args.join(" ")}`);
  }

  const r = spawnSync("npm", args, {
    stdio: "inherit",
    cwd: process.cwd(),
    // npm is npm.cmd on Windows; spawn without shell misses it.
    shell: process.platform === "win32",
  });
  return r.status ?? 1;
}
