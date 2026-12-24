import assert from "node:assert/strict";
import { test } from "node:test";

import { bundledPolicyDir } from "../src/paths.js";
import { loadPolicyPack } from "../src/policy/load.js";
import { buildPatternIndex, rulesMatchingLine } from "../src/scan/pattern-index.js";

process.env.YANG_PQC_POLICY_DIR = bundledPolicyDir();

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

test("bsi-sn-dl-sensitive ignores UI archived row selectors", () => {
  assert.equal(snDlHits('tr[data-role="btn.gr-archived-row"]').length, 0);
  assert.equal(snDlHits("data archive retention for records").length, 1);
});

test("bsi-sn-dl-sensitive ignores tar archive variable next to unpack policy param", () => {
  const line =
    "tar_zst::unpack_reader_with(archive, dest, policy, hooks).map_err(|err| match err.kind() {";
  assert.equal(snDlHits(line).length, 0);
});

test("bsi-sn-dl-sensitive flags archive retention phrase", () => {
  assert.equal(snDlHits("archive retention policy for backups").length, 1);
});