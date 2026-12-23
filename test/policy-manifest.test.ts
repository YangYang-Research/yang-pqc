import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import {
  buildPolicyManifest,
  parsePolicyManifest,
  policyPackCount,
  POLICY_MANIFEST_FILENAME,
} from "../src/policy/manifest.js";
import { packageRoot } from "../src/paths.js";

test("every bundled policy yaml has top-level version", () => {
  const built = buildPolicyManifest(join(packageRoot(), "policy"));
  assert.ok(built.files.every((f) => f.version >= 1));
});

test("bundled policy.manifest matches policy tree", () => {
  const policyRoot = join(packageRoot(), "policy");
  const onDisk = parsePolicyManifest(readFileSync(join(policyRoot, POLICY_MANIFEST_FILENAME), "utf8"));
  const built = buildPolicyManifest(policyRoot);
  assert.deepEqual(onDisk, built);
});

test("policyPackCount counts packs only", () => {
  const policyRoot = join(packageRoot(), "policy");
  const built = buildPolicyManifest(policyRoot);
  assert.equal(policyPackCount(built), 13);
  assert.ok(built.files.length > policyPackCount(built));
});