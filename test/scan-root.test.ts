import assert from "node:assert/strict";
import test from "node:test";
import {
  displayPathUnderScanRoot,
  formatLocationUnderScanRoot,
  isWithinScanRoot,
  toRelativeUnderScanRoot,
} from "../src/scan/scan-root.js";

test("displayPathUnderScanRoot stays under declared root", () => {
  const root = "/Users/me/repo";
  assert.equal(displayPathUnderScanRoot(root, "src/a.ts"), "/Users/me/repo/src/a.ts");
  assert.equal(displayPathUnderScanRoot(root, "../other/out.ts"), root);
  assert.equal(displayPathUnderScanRoot(root, "/Users/me/other/x.ts"), root);
});

test("formatLocationUnderScanRoot omits scan root prefix", () => {
  const root = "/Users/me/repo";
  assert.equal(formatLocationUnderScanRoot(root, "src/a.ts"), "src/a.ts");
  assert.equal(formatLocationUnderScanRoot(root, "/Users/me/repo/keys/x.pub"), "keys/x.pub");
  assert.equal(formatLocationUnderScanRoot(root, "/Users/me/other/x.pub"), "x.pub");
});

test("toRelativeUnderScanRoot rejects escape paths", () => {
  const root = "/Users/me/repo";
  assert.equal(toRelativeUnderScanRoot(root, "/Users/me/repo/src/a.ts"), "src/a.ts");
  assert.equal(toRelativeUnderScanRoot(root, "/Users/me/other/a.ts"), null);
  assert.ok(isWithinScanRoot(root, "/Users/me/repo/src/a.ts"));
  assert.ok(!isWithinScanRoot(root, "/Users/me/other/a.ts"));
});