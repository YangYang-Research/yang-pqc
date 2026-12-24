import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { packageRoot } from "../src/paths.js";

const summaryPath = join(
  packageRoot(),
  "yang-pqc-workspace/public-scan-crossval-20261224/crossval-summary.json",
);

test("public 10-repo crossval summary has source-backed manual lane", { skip: !existsSync(summaryPath) }, () => {
  const summary = JSON.parse(readFileSync(summaryPath, "utf8")) as {
    manual_method?: string;
    totals: {
      tool_findings: number;
      manual_inventory: number;
      manual_accept?: number;
      agree: number;
      tool_only: number;
      manual_only: number;
    };
    repos: unknown[];
  };
  assert.equal(summary.repos.length, 10);
  assert.match(summary.manual_method ?? "", /git-cache|source/i);
  const manual = summary.totals.manual_inventory ?? summary.totals.manual_accept ?? 0;
  assert.ok(manual > 0);
  assert.ok(summary.totals.agree > 0);
  assert.ok(summary.totals.tool_findings > summary.totals.agree);
});