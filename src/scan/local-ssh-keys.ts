import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { loadPolicyPack } from "../policy/load.js";
import type { CbomFinding } from "../types.js";
import { findingsFromSshKeyText } from "./material.js";

/** Optional ~/.ssh audit (C9). */
export function scanLocalSshKeys(packId: string): CbomFinding[] {
  const dir = join(homedir(), ".ssh");
  if (!existsSync(dir)) return [];
  const { rules } = loadPolicyPack(packId);
  const findings: CbomFinding[] = [];
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".pub") && name !== "authorized_keys" && !name.startsWith("id_")) continue;
    const abs = join(dir, name);
    try {
      const text = readFileSync(abs, "utf8");
      const rel = `~/.ssh/${name}`;
      for (const f of findingsFromSshKeyText(rel, text, rules)) {
        findings.push({ ...f, notes: "local ~/.ssh audit", location: { ...f.location, path: rel } });
      }
    } catch {
      /* skip */
    }
  }
  return findings;
}