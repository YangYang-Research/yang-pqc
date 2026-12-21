import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import {
  FALLBACK_DEFAULT_POLICY_PACK,
  getDefaultPolicyPack,
  setDefaultPolicyPack,
} from "../src/cli/policy-config.js";

test("default policy pack falls back without config", () => {
  const prev = process.env.YANG_PQC_CONFIG;
  const dir = mkdtempSync(join(tmpdir(), "yang-pqc-cfg-"));
  process.env.YANG_PQC_CONFIG = join(dir, "missing.json");
  try {
    assert.equal(getDefaultPolicyPack(), FALLBACK_DEFAULT_POLICY_PACK);
  } finally {
    if (prev === undefined) delete process.env.YANG_PQC_CONFIG;
    else process.env.YANG_PQC_CONFIG = prev;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("set-policy config persists and getDefaultPolicyPack reads it", () => {
  const prev = process.env.YANG_PQC_CONFIG;
  const dir = mkdtempSync(join(tmpdir(), "yang-pqc-cfg-"));
  const cfg = join(dir, "config.json");
  process.env.YANG_PQC_CONFIG = cfg;
  try {
    setDefaultPolicyPack("yyng-pqc-compliance");
    assert.equal(getDefaultPolicyPack(), "yyng-pqc-compliance");
    setDefaultPolicyPack("yyng-default");
    assert.equal(getDefaultPolicyPack(), "yyng-default");
  } finally {
    if (prev === undefined) delete process.env.YANG_PQC_CONFIG;
    else process.env.YANG_PQC_CONFIG = prev;
    rmSync(dir, { recursive: true, force: true });
  }
});