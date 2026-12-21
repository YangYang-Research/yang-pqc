import assert from "node:assert/strict";
import test from "node:test";
import { isBinaryProbe, readFileTextBounded } from "../src/scan/io.js";
import { writeFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

test("binary probe rejects null bytes", () => {
  assert.equal(isBinaryProbe(Buffer.from([0x48, 0x00, 0x49])), true);
  assert.equal(isBinaryProbe(Buffer.from("hello\n")), false);
});

test("bounded read skips huge text", () => {
  const dir = mkdtempSync(join(tmpdir(), "yang-pqc-"));
  const p = join(dir, "big.txt");
  writeFileSync(p, "a".repeat(3 * 1024 * 1024));
  const r = readFileTextBounded(p);
  assert.equal(r.ok, false);
  if (!r.ok) assert.equal(r.reason, "size");
});