import assert from "node:assert/strict";
import test from "node:test";
import { probeScanTargetLabel } from "../src/cli/probe-target.js";

test("probeScanTargetLabel prefers URLs", () => {
  assert.equal(
    probeScanTargetLabel(["https://a.example", "ssh://b.internal"], {}),
    "https://a.example, ssh://b.internal",
  );
});

test("probeScanTargetLabel falls back to tls-log and local ssh", () => {
  assert.equal(probeScanTargetLabel([], { tlsLogPath: "/tmp/tls.log" }), "/tmp/tls.log");
  assert.equal(probeScanTargetLabel([], { auditLocalKeys: true }), "~/.ssh (local audit)");
});