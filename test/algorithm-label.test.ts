import assert from "node:assert/strict";
import test from "node:test";
import { summarizeFindingAlgorithm } from "../src/scan/algorithm-label.js";

test("summarizeFindingAlgorithm extracts hash from createHash snippet", () => {
  assert.equal(
    summarizeFindingAlgorithm('return createHash("sha256").update(secret).digest("hex");'),
    "SHA-256",
  );
});

test("summarizeFindingAlgorithm leaves short PEM labels unchanged", () => {
  assert.equal(summarizeFindingAlgorithm("Ed25519"), "Ed25519");
});

test("summarizeFindingAlgorithm shortens dependency algorithm lists", () => {
  assert.equal(
    summarizeFindingAlgorithm("jwt: HS256, RS256 · classical_only"),
    "HS256, RS256",
  );
});