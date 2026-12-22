import assert from "node:assert/strict";
import test from "node:test";
import { countSnapshot, readSnapshot, verifyAgainstSnapshot, writeSnapshot } from "../src/snapshot.js";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { CbomFinding } from "../src/types.js";

const f = (fp: string): CbomFinding => ({
  id: `sha384:${fp}`,
  source: "code",
  rule_id: "test",
  location: { path: "a.ts", line: 1 },
  post_quantum_impact: "classical_weak",
  nist_status: "allowed",
  policy_violations: [],
  recommended: [],
  priority: "P2",
  severity: "medium",
  fingerprint: fp,
});

test("writeSnapshot embeds policy", () => {
  const dir = mkdtempSync(join(tmpdir(), "ypqc-snap-"));
  try {
    const path = join(dir, "snap.json");
    writeSnapshot(path, "yyng-default", [f("aa".repeat(48))]);
    const raw = JSON.parse(readFileSync(path, "utf8")) as { policy: string; version: number };
    assert.equal(raw.version, 1);
    assert.equal(raw.policy, "yyng-default");
    const loaded = readSnapshot(path);
    assert.equal(loaded.policy, "yyng-default");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("snapshot verify detects new finding", () => {
  const snapshot = countSnapshot([f("aa".repeat(48))]);
  const scan = [f("aa".repeat(48)), f("bb".repeat(48))];
  const added = verifyAgainstSnapshot(scan, snapshot);
  assert.equal(added.length, 1);
});