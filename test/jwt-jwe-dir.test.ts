import assert from "node:assert/strict";
import { test } from "node:test";
import { loadPolicyPack } from "../src/policy/load.js";
import { buildPatternIndex, rulesMatchingLine } from "../src/scan/pattern-index.js";

test("jwt-jwe-key-management ignores dirname/direct/wrangler dir", () => {
  const { rules } = loadPolicyPack("yyng-default");
  const rule = rules.find((r) => r.id === "jwt-jwe-key-management");
  assert.ok(rule);
  const { entries } = buildPatternIndex([rule!]);

  const benign = [
    "import { dirname, join } from 'node:path';",
    "invocation: { kind: 'direct' }",
    '"dir": "src"',
    "const root = mkdtempSync(join(tmpdir(), 'x-'));",
  ];
  for (const line of benign) {
    assert.equal(rulesMatchingLine(line, entries).length, 0, line);
  }

  assert.ok(
    rulesMatchingLine('"alg":"dir","enc":"A256GCM"', entries).length > 0,
  );
});