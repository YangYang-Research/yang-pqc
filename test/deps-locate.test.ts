import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dependencyPolicyViolations,
  findDependencyDeclarationLine,
  formatDependencyAlgorithm,
} from "../src/scan/deps/locate.js";

test("findDependencyDeclarationLine in package.json", () => {
  const text = `{\n  "dependencies": {\n    "jose": "^5.9.6"\n  }\n}\n`;
  assert.equal(findDependencyDeclarationLine(text, "package.json", "jose"), 3);
});

test("dependencyPolicyViolations are posture-wide not package-named", () => {
  assert.deepEqual(dependencyPolicyViolations("hybrid_capable", "jwt", "catalog"), [
    "yyng.deps.hybrid_capable.jwt",
  ]);
  assert.deepEqual(dependencyPolicyViolations("classical_only", "tls", "catalog"), [
    "yyng.deps.classical_only.tls",
  ]);
  assert.deepEqual(dependencyPolicyViolations("unknown", undefined, "heuristic"), [
    "yyng.deps.heuristic.unspecified",
  ]);
});

test("formatDependencyAlgorithm combines role and catalog algs", () => {
  const s = formatDependencyAlgorithm("jwt", ["HS384", "RS256"], "hybrid_capable");
  assert.match(s, /jwt: HS384/);
  assert.match(s, /hybrid_capable/);
});