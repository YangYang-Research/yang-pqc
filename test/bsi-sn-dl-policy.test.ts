import assert from "node:assert/strict";
import { test } from "node:test";

import { loadPolicyPack } from "../src/policy/load.js";
import { buildPatternIndex, rulesMatchingLine } from "../src/scan/pattern-index.js";

function snDlHits(line: string) {
  const { rules } = loadPolicyPack("bsi-tr-02102");
  const rule = rules.find((r) => r.id === "bsi-sn-dl-sensitive");
  assert.ok(rule);
  const { entries } = buildPatternIndex([rule]);
  return rulesMatchingLine(line, entries);
}

test("bsi-sn-dl-sensitive skips agent memory doc comments", () => {
  const line = "//! Agent short-term / long-term memory contracts.";
  assert.equal(snDlHits(line).length, 0);
});

test("bsi-sn-dl-sensitive flags long-term retention context", () => {
  const line = "retention_policy: long-term archive for compliance records";
  assert.equal(snDlHits(line).length, 1);
});

test("bsi-sn-dl-sensitive flags cold storage", () => {
  assert.equal(snDlHits("tier: cold-storage bucket for backups").length, 1);
});