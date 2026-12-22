import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { listPolicyPackIds, normalizePolicyPackId, YYNG_DEFAULT_PACK } from "../policy/load.js";

export const FALLBACK_DEFAULT_POLICY_PACK = YYNG_DEFAULT_PACK;

interface PolicyUserConfig {
  default_policy_pack?: string;
}

function configPath(): string {
  const override = process.env.YANG_PQC_CONFIG?.trim();
  if (override) return override;
  return join(homedir(), ".yang-pqc", "config.json");
}

function readConfig(): PolicyUserConfig {
  try {
    const raw = readFileSync(configPath(), "utf8");
    return JSON.parse(raw) as PolicyUserConfig;
  } catch {
    return {};
  }
}

function writeConfig(cfg: PolicyUserConfig): void {
  const path = configPath();
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${JSON.stringify(cfg, null, 2)}\n`, "utf8");
}

/** Pack id used when scan/snapshot/verify omit `--policy`. */
export function getDefaultPolicyPack(): string {
  const raw = readConfig().default_policy_pack?.trim();
  const id = raw ? normalizePolicyPackId(raw) : "";
  if (!id) return FALLBACK_DEFAULT_POLICY_PACK;
  if (!listPolicyPackIds().includes(id)) return FALLBACK_DEFAULT_POLICY_PACK;
  return id;
}

export function setDefaultPolicyPack(packId: string): void {
  const id = normalizePolicyPackId(packId.trim());
  if (!id) throw new Error("Policy pack id must not be empty");
  const ids = listPolicyPackIds();
  if (!ids.includes(id)) {
    throw new Error(`Unknown policy pack: ${id}`);
  }
  const cfg = readConfig();
  cfg.default_policy_pack = id;
  writeConfig(cfg);
}

export function defaultPolicyConfigPath(): string {
  return configPath();
}