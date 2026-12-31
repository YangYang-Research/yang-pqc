import assert from "node:assert/strict";
import test from "node:test";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { runScan } from "../src/scan/index.js";
import { renderSarif } from "../src/report/sarif.js";
import { renderCycloneDx } from "../src/report/cyclonedx.js";

const fixtureRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../fixtures/sample-repo");

test("fixture scan finds HS256 and deps", async () => {
  const result = await runScan({ root: fixtureRoot, policyPack: "yyng-default" });
  assert.ok(result.findings.length > 0);
  for (const f of result.findings) {
    const status = f.status ?? "open";
    const okStatus =
      status === "open" ||
      (status === "compliant" && (f.priority === "P5" || f.rule_id.startsWith("inv-")));
    assert.ok(okStatus, `finding ${f.id} status ${status}`);
  }
  assert.ok(result.findings.some((x) => x.rule_id.includes("jwt") || x.algorithm?.includes("HS256")));
  assert.ok(result.findings.some((x) => x.source === "dependency"));
  assert.ok(
    result.findings.some(
      (x) =>
        x.location.path.includes("keys/host.pub") ||
        x.rule_id === "asymmetric-openssh-pub" ||
        x.rule_id === "x25519-x448-classical-kex",
    ),
    "expected SSH public key material under keys/",
  );
});

test("sarif and cyclonedx export", async () => {
  const result = await runScan({ root: fixtureRoot, policyPack: "yyng-default" });
  const sarif = renderSarif(result) as { version: string; runs: unknown[] };
  assert.equal(sarif.version, "2.1.0");
  assert.ok(sarif.runs.length > 0);
  const cdx = renderCycloneDx(result) as { bomFormat: string };
  assert.equal(cdx.bomFormat, "CycloneDX");
});