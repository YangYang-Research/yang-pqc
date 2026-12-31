import assert from "node:assert/strict";
import test from "node:test";
import { DEPRECATED_POLICY_RULE_IDS, loadPolicyPack } from "../src/policy/load.js";

test("loads default merged policy", () => {
  const { rules } = loadPolicyPack("yyng-default");
  assert.ok(rules.length > 5);
  assert.ok(rules.some((r) => r.id === "jwt-hs256"));
});

test("deprecated inventory duplicate rules never load", () => {
  const { rules } = loadPolicyPack("yyng-default");
  for (const id of DEPRECATED_POLICY_RULE_IDS) {
    assert.equal(rules.some((r) => r.id === id), false, `stale rule ${id} must be dropped`);
  }
  const inv = rules.find((r) => r.id === "inv-sha384-plus");
  assert.equal(inv?.priority, "P5");
  assert.equal(inv?.severity, "info");
});