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

export function runUpdate(tag: string, yes: boolean): number {
  printCliBanner("root");
  const isGlobal = (() => {
    try {
      const out = execSync(`npm root -g`, { encoding: "utf8" }).trim();
      return import.meta.url.includes(out);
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

  const r = spawnSync("npm", args, { stdio: "inherit", cwd: process.cwd() });
  return r.status ?? 1;
}