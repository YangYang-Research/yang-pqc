import { readFileSync } from "node:fs";
import { join } from "node:path";
import { stringify } from "yaml";
import { getDefaultPolicyPack } from "../cli/policy-config.js";
import { policyDir } from "../paths.js";
import {
  listPolicyPackIds,
  listPolicyPackIdsForDisplay,
  loadPackMeta,
  loadPolicyPack,
  normalizePolicyPackId,
  YYNG_DEFAULT_PACK,
} from "../policy/load.js";

export type PolicyPackSummary = {
  id: string;
  version: number;
  rule_count: number;
  includes: string[];
  is_default: boolean;
  merged: boolean;
};

export function listPolicyPacksForDashboard(): {
  default_policy_pack: string;
  policies: PolicyPackSummary[];
} {
  const defaultPack = getDefaultPolicyPack();
  const policies = listPolicyPackIdsForDisplay().map((id) => {
    const meta = loadPackMeta(id);
    const { rules } = loadPolicyPack(id);
    return {
      id,
      version: meta.version,
      rule_count: rules.length,
      includes: meta.includes,
      is_default: id === defaultPack,
      merged: id === YYNG_DEFAULT_PACK,
    };
  });
  return { default_policy_pack: defaultPack, policies };
}

export type PolicyRuleYaml = {
  id: string;
  yaml: string;
};

export type PolicyPackDetail = {
  id: string;
  version: number;
  yaml: string;
  rules: PolicyRuleYaml[];
};

export function readPolicyPackDetail(packId: string): PolicyPackDetail {
  const id = normalizePolicyPackId(packId.trim());
  if (!id || !listPolicyPackIds().includes(id)) {
    throw new Error("Policy pack not found");
  }
  const meta = loadPackMeta(id);
  const yaml = readFileSync(join(policyDir(), "packs", `${id}.yaml`), "utf8");
  const { rules } = loadPolicyPack(id);
  return {
    id,
    version: meta.version,
    yaml,
    rules: rules.map((rule) => ({
      id: rule.id,
      yaml: stringify(rule).trimEnd() + "\n",
    })),
  };
}