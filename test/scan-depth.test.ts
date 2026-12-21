import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_SCAN_MAX_DEPTH, MAX_SCAN_MAX_DEPTH, parseScanMaxDepth } from "../src/scan/depth.js";

test("parseScanMaxDepth defaults and bounds", () => {
  assert.equal(parseScanMaxDepth(undefined), DEFAULT_SCAN_MAX_DEPTH);
  assert.equal(parseScanMaxDepth(""), DEFAULT_SCAN_MAX_DEPTH);
  assert.equal(parseScanMaxDepth("10"), 10);
  assert.equal(parseScanMaxDepth("20"), MAX_SCAN_MAX_DEPTH);
  assert.throws(() => parseScanMaxDepth("21"), /--max-depth/);
  assert.throws(() => parseScanMaxDepth("0"), /--max-depth/);
});