import assert from "node:assert/strict";
import { test } from "node:test";
import { isAllowlistedMatch } from "../src/scan/allowlist-context.js";
import type { PolicyRule } from "../types.js";

const rule = (tags: string[]): PolicyRule => ({
  id: "test",
  category: "hash",
  patterns: [],
  post_quantum: "grover_weakened",
  nist_status: "allowed",
  recommend: [],
  priority: "P2",
  severity: "medium",
  allowlist_tags: tags,
});

test("rfc7636_pkce allowlists OAuth code_verifier digest", () => {
  const r = rule(["rfc7636_pkce"]);
  assert.ok(
    isAllowlistedMatch(r, {
      path: "oauth.ts",
      line: 'await crypto.subtle.digest("SHA-256", new TextEncoder().encode(codeVerifier))',
      snippet: 'digest("SHA-256", encode(codeVerifier))',
    }),
  );
});

test("content_hash_only allowlists file checksum createHash", () => {
  const r = rule(["content_hash_only"]);
  assert.ok(
    isAllowlistedMatch(r, {
      path: "file.ts",
      line: "return createHash('sha256').update(body).digest('hex');",
      snippet: "createHash('sha256').update(body)",
    }),
  );
});

test("content_hash_only allowlists hashlib file checksum", () => {
  const r = rule(["content_hash_only"]);
  assert.ok(
    isAllowlistedMatch(r, {
      path: "file.py",
      line: "return hashlib.sha256(body).hexdigest()  # file checksum",
      snippet: "hashlib.sha256(body).hexdigest()",
    }),
  );
});