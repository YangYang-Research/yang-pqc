import assert from "node:assert/strict";
import test from "node:test";
import {
  byPriorityFromSummaryJson,
  riskPriorityTotal,
} from "../src/web/report-summary.js";

test("byPriorityFromSummaryJson parses scan summary", () => {
  const raw = JSON.stringify({
    by_priority: { P1: 2, P2: 1, P3: 0, P4: 0, P5: 5 },
  });
  const bp = byPriorityFromSummaryJson(raw);
  assert.equal(riskPriorityTotal(bp), 3);
  assert.equal(bp.P5, 5);
});