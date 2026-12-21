import assert from "node:assert/strict";
import test from "node:test";
import {
  assertOutputExtension,
  parseScanFormat,
  formatExtension,
} from "../src/cli/scan-output.js";

test("parseScanFormat", () => {
  assert.equal(parseScanFormat("json"), "json");
  assert.equal(parseScanFormat("markdown"), "md");
  assert.equal(parseScanFormat(undefined), undefined);
  assert.equal(parseScanFormat("nope"), undefined);
});

test("assertOutputExtension matches format", () => {
  assertOutputExtension("out.json", "json");
  assertOutputExtension("out.md", "md");
  assertOutputExtension("out.sarif", "sarif");
  assert.throws(() => assertOutputExtension("out.txt", "json"));
  assert.throws(() => assertOutputExtension("out.sarif", "json"));
});

test("formatExtension", () => {
  assert.equal(formatExtension("cyclonedx"), ".json");
});