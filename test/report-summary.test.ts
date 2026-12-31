import assert from "node:assert/strict";
import test from "node:test";
import { quantumReadinessScoreFromSummaryJson } from "../src/web/report-summary.js";

test("quantumReadinessScoreFromSummaryJson parses score", () => {
  const json = JSON.stringify({ quantum_readiness_score: 72.4, total: 1 });
  assert.equal(quantumReadinessScoreFromSummaryJson(json), 72);
});

test("quantumReadinessScoreFromSummaryJson clamps and handles missing", () => {
  assert.equal(quantumReadinessScoreFromSummaryJson(JSON.stringify({})), null);
  assert.equal(
    quantumReadinessScoreFromSummaryJson(JSON.stringify({ quantum_readiness_score: 150 })),
    100,
  );
});