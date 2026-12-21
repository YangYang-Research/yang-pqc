import assert from "node:assert/strict";
import { test } from "node:test";
import { loadPolicyPack } from "../src/policy/load.js";
import { buildPatternIndex, rulesMatchingLine } from "../src/scan/pattern-index.js";

test("tls export patterns ignore shell export keyword", () => {
  const { rules } = loadPolicyPack("yyng-default");
  for (const id of ["tls-classical-kex-cipher", "moz-rc4-export"]) {
    const rule = rules.find((r) => r.id === id);
    assert.ok(rule, id);
    const { entries } = buildPatternIndex([rule!]);
  assert.equal(rulesMatchingLine("export FOO=bar", entries).length, 0, id);
  }
});

test("pci-export-cipher ignores anon auth/product copy", () => {
  const { rules } = loadPolicyPack("pci-dss-crypto");
  const rule = rules.find((r) => r.id === "pci-export-cipher");
  assert.ok(rule);
  const { entries } = buildPatternIndex([rule!]);

  const benign = [
    "Public route (anon TOTP). Optional Bearer JWT attaches `user_id`.",
    "# Anon public-route request TOTP (X-Yang-Request-Totp).",
    "anonymous_id:",
    "/** Shared secret for anon public-route TOTP (X-Yang-Request-Totp).",
    "// Studio Security Preview → YSS → YSecE (anon light OK; JWT still required upstream)",
  ];
  for (const line of benign) {
    assert.equal(rulesMatchingLine(line, entries).length, 0, line);
  }

  const weakTls = [
    "ssl_ciphers HIGH:!aNULL:!MD5:DH_anon_WITH_AES_128_CBC_SHA",
    "CipherString = ECDHE-RSA-AES256-GCM-SHA384:ECDH_anon_WITH_AES_128_GCM_SHA256",
    "TLS_RSA_EXPORT_WITH_RC4_40_MD5",
  ];
  for (const line of weakTls) {
    assert.ok(rulesMatchingLine(line, entries).length > 0, line);
  }
});