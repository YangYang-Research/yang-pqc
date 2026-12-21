import assert from "node:assert/strict";
import test from "node:test";
import { listPolicyPackIds, loadPackMeta, loadPolicyPack } from "../src/policy/load.js";

test("lists pack ids", () => {
  const ids = listPolicyPackIds();
  assert.ok(ids.includes("yyng-default"));
  assert.ok(ids.includes("yyng-pqc-compliance"));
  for (const id of [
    "cnsa-2.0",
    "nist-sp800-131a",
    "nist-ir8547-full",
    "bsi-tr-02102",
    "eu-pqc-joint-2030",
    "pci-dss-crypto",
    "sp800-208-firmware",
    "pqc-inventory-positive",
    "mozilla-intermediate-tls",
  ]) {
    assert.ok(ids.includes(id), `missing pack ${id}`);
  }
});

test("default merge count", () => {
  const { rules } = loadPolicyPack("yyng-default");
  assert.ok(rules.length >= 80, `yyng-default rules ${rules.length}`);
  const yyng = loadPolicyPack("yyng-pqc-compliance");
  assert.ok(yyng.rules.length >= 25);
  const { includes } = loadPackMeta("yyng-default");
  assert.ok(includes.length >= 10);
});

test("compliance packs load rules", () => {
  for (const id of ["cnsa-2.0", "nist-ir8547-full", "bsi-tr-02102", "pqc-inventory-positive"]) {
    const { rules } = loadPolicyPack(id);
    assert.ok(rules.length >= 4, `${id} rule count`);
  }
});