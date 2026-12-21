import assert from "node:assert/strict";
import test from "node:test";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { runScan } from "../src/scan/index.js";
import { renderSarif } from "../src/report/sarif.js";
import { renderCycloneDx } from "../src/report/cyclonedx.js";

const fixtureRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../fixtures/sample-repo");

test("fixture scan finds HS256 and deps", () => {
  const result = runScan({ root: fixtureRoot, policyPack: "default", skipDeps: false });
  assert.ok(result.findings.length > 0);
  assert.ok(result.findings.some((x) => x.rule_id.includes("jwt") || x.algorithm?.includes("HS256")));
  assert.ok(result.findings.some((x) => x.source === "dependency"));
});

test("sarif and cyclonedx export", () => {
  const result = runScan({ root: fixtureRoot, policyPack: "default" });
  const sarif = renderSarif(result) as { version: string; runs: unknown[] };
  assert.equal(sarif.version, "2.1.0");
  assert.ok(sarif.runs.length > 0);
  const cdx = renderCycloneDx(result) as { bomFormat: string };
  assert.equal(cdx.bomFormat, "CycloneDX");
});