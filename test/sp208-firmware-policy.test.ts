import assert from "node:assert/strict";
import { join } from "node:path";
import test from "node:test";
import { loadPolicyPack } from "../src/policy/load.js";
import { packageRoot } from "../src/paths.js";

test.before(() => {
  process.env.YANG_PQC_POLICY_DIR = join(packageRoot(), "policy");
});

const CI_WORKFLOW = `
id: codesign
uses: block/apple-codesign-action@v1.1.0
osx-codesign-role: \${{ secrets.OSX_CODESIGN_ROLE }}
codesign --verify --deep --strict --verbose=2 "$app"
`;

const FIRMWARE_LINE = "Verify ECDSA signature over firmware image before secure boot";

test("sp208-ecdsa-firmware does not match macOS CI codesign workflow lines", () => {
  const rule = loadPolicyPack("sp800-208-firmware").rules.find((r) => r.id === "sp208-ecdsa-firmware");
  assert.ok(rule);
  for (const pattern of rule!.patterns) {
    const re = new RegExp(pattern, "gi");
    assert.equal(re.test(CI_WORKFLOW), false, `pattern ${pattern} should not match CI workflow`);
    re.lastIndex = 0;
  }
});

test("sp208-ecdsa-firmware still matches firmware classical signature context", () => {
  const rule = loadPolicyPack("sp800-208-firmware").rules.find((r) => r.id === "sp208-ecdsa-firmware");
  assert.ok(rule);
  const matched = rule!.patterns.some((pattern) => new RegExp(pattern, "gi").test(FIRMWARE_LINE));
  assert.ok(matched);
});