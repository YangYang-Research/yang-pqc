import { existsSync } from "node:fs";
import { join, dirname } from "node:path";

/** Parse Gradle version catalog (`gradle/libs.versions.toml`). */

export interface GradleCatalogLibrary {
  /** Maven coordinate `group:artifact` */
  name: string;
  version: string;
}

export function parseGradleVersionCatalog(text: string): Map<string, GradleCatalogLibrary> {
  const versions = new Map<string, string>();
  const out = new Map<string, GradleCatalogLibrary>();

  let section: "none" | "versions" | "libraries" = "none";
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    if (line === "[versions]") {
      section = "versions";
      continue;
    }
    if (line === "[libraries]" || line === "[libraries.android]" || line.startsWith("[libraries.")) {
      section = "libraries";
      continue;
    }
    if (line.startsWith("[") && !line.startsWith("[libraries")) {
      if (section === "libraries") break;
      section = "none";
      continue;
    }

    if (section === "versions") {
      const m = /^([a-zA-Z0-9_.-]+)\s*=\s*"([^"]+)"/.exec(line);
      if (m) versions.set(m[1], m[2]);
      continue;
    }

    if (section !== "libraries") continue;

    const aliasEq = /^([a-zA-Z0-9_.-]+)\s*=\s*\{(.+)\}$/.exec(line);
    if (!aliasEq) continue;
    const alias = aliasEq[1];
    const body = aliasEq[2];

    const module = /module\s*=\s*"([^"]+)"/.exec(body)?.[1];
    const group = /group\s*=\s*"([^"]+)"/.exec(body)?.[1];
    const artifact = /name\s*=\s*"([^"]+)"/.exec(body)?.[1];
    let coord: string | null = null;
    if (module) {
      const parts = module.split(":");
      coord = parts.length >= 2 ? `${parts[0]}:${parts[1]}` : module;
    } else if (group && artifact) {
      coord = `${group}:${artifact}`;
    }
    if (!coord) continue;

    let version =
      /version\s*=\s*"([^"]+)"/.exec(body)?.[1] ??
      /version\.ref\s*=\s*"([^"]+)"/.exec(body)?.[1] ??
      "*";
    if (!/^\d/.test(version) && version !== "*") {
      version = versions.get(version) ?? "*";
    }

    out.set(alias, { name: coord, version });
  }

  return out;
}

/** Nearest `gradle/libs.versions.toml` walking up from `projectDir`. */
export function findGradleVersionCatalogPath(projectDir: string): string | null {
  let dir = projectDir;
  for (let depth = 0; depth < 6; depth++) {
    const p = join(dir, "gradle", "libs.versions.toml");
    if (existsSync(p)) return p;
    const parent = dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}
