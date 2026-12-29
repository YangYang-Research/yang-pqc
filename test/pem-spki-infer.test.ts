import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { packageRoot } from "../src/paths.js";
import { algorithmLabelForPem, inferKeyProfileFromPem } from "../src/scan/pem-spki-infer.js";

test("inferKeyProfileFromPem detects RSA inside generic PUBLIC KEY PEM", () => {
  const pem = readFileSync(
    join(packageRoot(), "fixtures/sample-repo/keys/legacy.pem"),
    "utf8",
  );
  const profile = inferKeyProfileFromPem(pem, "PUBLIC KEY");
  assert.ok(profile);
  assert.equal(profile.kind, "rsa");
  assert.match(profile.label, /^RSA(-\d+)?$/);
  assert.equal(algorithmLabelForPem(pem, "PUBLIC KEY"), profile.label);
});