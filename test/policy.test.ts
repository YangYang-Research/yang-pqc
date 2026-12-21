import assert from "node:assert/strict";
import test from "node:test";
import { loadPolicyPack } from "../src/policy/load.js";

test("loads default merged policy", () => {
  const { rules } = loadPolicyPack("yyng-default");
  assert.ok(rules.length > 5);
  assert.ok(rules.some((r) => r.id === "jwt-hs256"));
});