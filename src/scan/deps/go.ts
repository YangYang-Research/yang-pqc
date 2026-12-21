import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import type { ScanFileStore } from "../file-store.js";

export interface GoDep {
  module: string;
  version: string;
  scope: "direct" | "transitive";
  manifest_path: string;
}

export function collectGoDeps(projectDir: string, store?: ScanFileStore): GoDep[] {
  const modPath = join(projectDir, "go.mod");
  if (!existsSync(modPath)) return [];
  let text: string;
  if (store) {
    const read = store.getText(modPath);
    if (!read.ok) return [];
    text = read.text;
  } else {
    text = readFileSync(modPath, "utf8");
  }
  const deps: GoDep[] = [];
  const requireBlock = /require\s*\(([\s\S]*?)\)/m.exec(text);
  const lines = requireBlock ? requireBlock[1].split("\n") : text.split("\n").filter((l) => l.trim().startsWith("require "));
  for (const line of lines) {
    const m = /^\s*([\w./-]+)\s+v([\^\w./-]+)/.exec(line.trim());
    if (m) {
      deps.push({
        module: m[1],
        version: m[2],
        scope: "direct",
        manifest_path: "go.mod",
      });
    }
  }
  return deps;
}