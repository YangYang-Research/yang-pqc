import { execSync, spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { packageRoot } from "../paths.js";

const PACKAGE = "@yangyangxresearch/yang-pqc-scan";

export function currentVersion(): string {
  const pkgPath = join(packageRoot(), "package.json");
  const pkg = JSON.parse(readFileSync(pkgPath, "utf8")) as { version: string };
  return pkg.version;
}

async function fetchLatest(tag: string): Promise<string | null> {
  try {
    const url = `https://registry.npmjs.org/${PACKAGE.replace("/", "%2F")}/${tag}`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const body = (await res.json()) as { version?: string };
    return body.version ?? null;
  } catch {
    return null;
  }
}

function semverLt(a: string, b: string): boolean {
  const pa = a.split(".").map(Number);
  const pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d < 0) return true;
    if (d > 0) return false;
  }
  return false;
}

export async function runUpdateCheck(tag: string, json: boolean): Promise<number> {
  const current = currentVersion();
  const latest = await fetchLatest(tag);
  if (!latest) {
    console.warn("yang-pqc-scan: could not reach npm registry");
    return 0;
  }
  const outdated = semverLt(current, latest);
  if (json) {
    console.log(JSON.stringify({ current, latest, outdated }, null, 2));
  } else {
    console.log(
      outdated
        ? `Outdated: ${current} → latest ${tag} is ${latest}. Run: yang-pqc-scan update`
        : `Up to date (${current})`,
    );
  }
  return outdated ? 2 : 0;
}

export function runUpdate(tag: string, yes: boolean): number {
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