import assert from "node:assert/strict";
import test from "node:test";
import {
  commonNameFromSubjectDn,
  formatLiveTlsCertSnippet,
} from "../src/scan/cert-snippet.js";

test("formatLiveTlsCertSnippet reads CN clearly", () => {
  assert.equal(commonNameFromSubjectDn("CN=yyng.icu"), "yyng.icu");
  assert.equal(
    formatLiveTlsCertSnippet("CN=yyng.icu", "ECDSA P-384"),
    "Server certificate · ECDSA P-384 · yyng.icu",
  );
});