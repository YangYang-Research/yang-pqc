import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { parse } from "yaml";
import { bundledPolicyDir, packageRoot } from "../src/paths.js";
import { loadPolicyPack } from "../src/policy/load.js";
import {
  mergePlaybookCatalog,
  syntheticPlaybookRuleIds,
} from "../src/policy/playbook-templates.js";
import type { PlaybookRef } from "../src/types.js";

test("playbook.yaml covers every yyng-default rule and synthetic probes", () => {
  const policyRoot = join(packageRoot(), "policy");
  const doc = parse(readFileSync(join(policyRoot, "playbook.yaml"), "utf8")) as {
    entries: Record<string, PlaybookRef>;
  };
  process.env.YANG_PQC_POLICY_DIR = bundledPolicyDir();
  const { rules } = loadPolicyPack("yyng-default");
  const merged = mergePlaybookCatalog(rules, doc.entries);
  for (const rule of rules) {
    assert.ok(merged[rule.id]?.summary, `missing playbook for ${rule.id}`);
  }
  for (const id of syntheticPlaybookRuleIds()) {
    assert.ok(merged[id]?.summary, `missing synthetic playbook for ${id}`);
  }
  assert.equal(Object.keys(doc.entries).length, Object.keys(merged).length);
});