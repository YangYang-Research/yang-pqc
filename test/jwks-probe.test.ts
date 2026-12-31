import assert from "node:assert/strict";
import { describe, it, afterEach } from "node:test";
import {
  isJwksAbsentHttpStatus,
  scanJwksUrls,
} from "../src/scan/jwks-probe.js";

describe("jwks-probe", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it("isJwksAbsentHttpStatus treats 404 and 410 as absent", () => {
    assert.equal(isJwksAbsentHttpStatus(404), true);
    assert.equal(isJwksAbsentHttpStatus(410), true);
    assert.equal(isJwksAbsentHttpStatus(403), false);
    assert.equal(isJwksAbsentHttpStatus(500), false);
  });

  it("scanJwksUrls skips finding when JWKS URL returns 404", async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("openid-configuration")) {
        return new Response("not found", { status: 404 });
      }
      if (url.includes("jwks.json")) {
        return new Response("not found", { status: 404 });
      }
      throw new Error(`unexpected fetch ${url}`);
    }) as typeof fetch;

    const findings = await scanJwksUrls(["https://example.com"], []);
    assert.equal(findings.length, 0);
  });

  it("scanJwksUrls still reports inconclusive on non-absent HTTP errors", async () => {
    globalThis.fetch = (async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("openid-configuration")) {
        return new Response("not found", { status: 404 });
      }
      if (url.includes("jwks.json")) {
        return new Response("error", { status: 503 });
      }
      throw new Error(`unexpected fetch ${url}`);
    }) as typeof fetch;

    const findings = await scanJwksUrls(["https://example.com"], []);
    assert.equal(findings.length, 1);
    assert.equal(findings[0]?.rule_id, "jwks-probe-inconclusive");
  });
});