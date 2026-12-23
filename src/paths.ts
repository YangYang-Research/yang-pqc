import { existsSync, readFileSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parsePolicyManifest, POLICY_MANIFEST_FILENAME } from "./policy/manifest.js";

const moduleDir = dirname(fileURLToPath(import.meta.url));

export function packageRoot(): string {
  return join(moduleDir, "..");
}

export function bundledPolicyDir(): string {
  return join(packageRoot(), "policy");
}

export function userPolicyDir(): string {
  const override = process.env.YANG_PQC_POLICY_DIR?.trim();
  if (override) return override;
  return join(homedir(), ".yang-pqc", "policy");
}

function userPolicyPackDirHasPacks(dir: string): boolean {
  const packs = join(dir, "packs");
  if (!existsSync(packs)) return false;
  try {
    return readdirSync(packs).some((f) => f.endsWith(".yaml"));
  } catch {
    return false;
  }
}

function userPolicyDirIsActive(dir: string): boolean {
  if (!userPolicyPackDirHasPacks(dir)) return false;
  const manifestPath = join(dir, POLICY_MANIFEST_FILENAME);
  if (!existsSync(manifestPath)) return false;
  try {
    parsePolicyManifest(readFileSync(manifestPath, "utf8"));
    return true;
  } catch {
    return false;
  }
}

/** Bundled ship policy, or `yang-pqc policy --update` copy under `~/.yang-pqc/policy`. */
export function policyDir(): string {
  const user = userPolicyDir();
  if (userPolicyDirIsActive(user)) return user;
  return bundledPolicyDir();
}