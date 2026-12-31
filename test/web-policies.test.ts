import assert from "node:assert/strict";
import test from "node:test";
import { listPolicyPacksForDashboard, readPolicyPackDetail } from "../src/web/policies.js";

test("listPolicyPacksForDashboard returns bundled packs and a default", () => {
  const { default_policy_pack, policies } = listPolicyPacksForDashboard();
  assert.ok(policies.length >= 10);
  assert.ok(policies.some((p) => p.id === "yyng-default" && p.merged));
  assert.ok(policies.some((p) => p.id === "nist-ir8547" && p.rule_count > 0));
  assert.equal(policies.filter((p) => p.is_default).length, 1);
  assert.equal(
    policies.find((p) => p.is_default)?.id,
    default_policy_pack,
  );
  assert.equal(policies[0]?.id, "yyng-default");
});

test("readPolicyPackDetail returns pack yaml and rule yaml", () => {
  const detail = readPolicyPackDetail("nist-ir8547");
  assert.equal(detail.id, "nist-ir8547");
  assert.match(detail.yaml, /^id: nist-ir8547/m);
  assert.ok(detail.rules.length >= 2);
  assert.match(detail.rules[0]!.yaml, /^id: /m);
  assert.throws(() => readPolicyPackDetail("../etc/passwd"), /not found/);
  assert.throws(() => readPolicyPackDetail("no-such-pack"), /not found/);
});