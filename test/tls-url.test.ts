import assert from "node:assert/strict";
import { test } from "node:test";
import { loadPolicyPack } from "../src/policy/load.js";
import { findingsFromTlsProbe, parseTlsScanUrl } from "../src/scan/tls-url.js";

test("parseTlsScanUrl normalizes bare host and https URL", () => {
  const a = parseTlsScanUrl("example.com");
  assert.equal(a.host, "example.com");
  assert.equal(a.port, 443);
  assert.equal(a.display, "https://example.com");

  const b = parseTlsScanUrl("https://example.com:8443/app");
  assert.equal(b.port, 8443);
  assert.ok(b.display.includes("8443"));
});

test("findingsFromTlsProbe flags TLS 1.2 and classical KEX", () => {
  const { rules } = loadPolicyPack("yyng-default");
  const hits = findingsFromTlsProbe("https://legacy.example", {
    protocol: "TLSv1.2",
    cipher: "TLS_ECDHE_RSA_WITH_AES_128_GCM_SHA256",
    certSubject: "CN=legacy.example",
    certKeyType: "rsa",
    certBits: 2048,
  }, rules);
  const ids = new Set(hits.map((h) => h.rule_id));
  assert.ok(ids.has("eu-tls-legacy") || ids.has("tls-min-version-tls12-cap"), [...ids].join(","));
  assert.ok(ids.has("tls-classical-kex-cipher"), [...ids].join(","));
  assert.ok(ids.has("tls-x509-classical-key"));
});