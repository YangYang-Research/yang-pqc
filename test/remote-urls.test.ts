import assert from "node:assert/strict";
import test from "node:test";
import {
  isSshUrl,
  isWebHttpsUrl,
  resolveJwksUrls,
  resolveSshUrls,
  tlsUrlsOnly,
} from "../src/scan/remote-urls.js";

test("resolveJwksUrls adds JWKS for https -u targets", () => {
  const urls = resolveJwksUrls(["https://auth.example.com/app", "smtp://mail:587"]);
  assert.ok(urls.includes("https://auth.example.com"));
  assert.equal(urls.length, 1);
});

test("resolveJwksUrls dedupes https origins", () => {
  const urls = resolveJwksUrls([
    "https://api.example.com/v1",
    "https://api.example.com/other",
    "smtp://mail:587",
  ]);
  assert.equal(urls.length, 1);
  assert.ok(urls.includes("https://api.example.com"));
  assert.ok(isWebHttpsUrl("example.com"));
});

test("tlsUrlsOnly strips ssh:// from -u list", () => {
  const u = ["https://a.test", "ssh://bastion", "smtp://m:587"];
  assert.deepEqual(tlsUrlsOnly(u), ["https://a.test", "smtp://m:587"]);
  assert.ok(isSshUrl("ssh://host"));
});

test("resolveSshUrls keeps ssh:// on -u", () => {
  const ssh = resolveSshUrls(["https://x", "ssh://a", "ssh://a"]);
  assert.deepEqual(ssh, ["ssh://a"]);
});