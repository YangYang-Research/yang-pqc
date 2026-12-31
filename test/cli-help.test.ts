import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const cli = resolve(dirname(fileURLToPath(import.meta.url)), "../dist/cli.js");

/** CLI baseline only accepts reviewed statuses; fresh scans export `open`. */
function markCbomFindingsResolved(reportPath: string): void {
  const report = JSON.parse(readFileSync(reportPath, "utf8")) as {
    findings: Array<{ status?: string }>;
  };
  for (const row of report.findings) {
    row.status = "resolved";
  }
  writeFileSync(reportPath, JSON.stringify(report));
}

function run(args: string[]): string {
  const r = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  return r.stdout;
}

test("web -h lists port and login", () => {
  const out = run(["web", "-h"]);
  assert.match(out, /--port/);
  assert.match(out, /--reset/);
  assert.match(out, /admin/);
  assert.match(out, /api\/v1\/cbom\/import/);
  assert.doesNotMatch(out, /--debug/);
});

test("scan -h lists scan options", () => {
  const out = run(["scan", "-h"]);
  assert.match(out, /Yang-PQC - CBOM \/ PQC Inventory Scan/);
  assert.match(out, /--policy/);
  assert.match(out, /--format/);
});

test("scan --help lists scan options", () => {
  const out = run(["scan", "--help"]);
  assert.match(out, /sarif/);
  assert.match(out, /--output/);
});

test("policy without subcommand prints usage like policy -h", () => {
  const bare = spawnSync(process.execPath, [cli, "policy"], { encoding: "utf8" });
  const help = spawnSync(process.execPath, [cli, "policy", "-h"], { encoding: "utf8" });
  assert.equal(bare.status, 0, bare.stderr || bare.stdout);
  assert.equal(help.status, 0, help.stderr || help.stdout);
  assert.equal(bare.stdout, help.stdout);
  assert.match(help.stdout, /--update/);
});

test("policy rejects positional subcommands", () => {
  const r = spawnSync(process.execPath, [cli, "policy", "list"], { encoding: "utf8" });
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /--list/);
});

test("policy --set-policy without pack fails outside TTY", () => {
  const r = spawnSync(process.execPath, [cli, "policy", "--set-policy"], { encoding: "utf8" });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /Pass a pack id/);
  assert.match(r.stderr, /^\s+yyng-default\s+\(/m);
});

test("policy --set-policy persists via config env", () => {
  const prev = process.env.YANG_PQC_CONFIG;
  const cfg = resolve(dirname(fileURLToPath(import.meta.url)), "../.tmp-test-policy-config.json");
  process.env.YANG_PQC_CONFIG = cfg;
  try {
    const set = spawnSync(process.execPath, [cli, "policy", "--set-policy", "yyng-default"], {
      encoding: "utf8",
    });
    assert.equal(set.status, 0, set.stderr || set.stdout);
    assert.match(set.stdout, /Default policy pack: yyng-default/);
  } finally {
    if (prev === undefined) delete process.env.YANG_PQC_CONFIG;
    else process.env.YANG_PQC_CONFIG = prev;
  }
});

test("policy --list runs", () => {
  const prev = process.env.YANG_PQC_CONFIG;
  const cfg = resolve(dirname(fileURLToPath(import.meta.url)), "../.tmp-policy-list-config.json");
  process.env.YANG_PQC_CONFIG = cfg;
  try {
    const env = {
      ...process.env,
      YANG_PQC_POLICY_DIR: resolve(dirname(fileURLToPath(import.meta.url)), "../policy"),
    };
    const set = spawnSync(process.execPath, [cli, "policy", "--set-policy", "yyng-default"], {
      encoding: "utf8",
      env,
    });
    assert.equal(set.status, 0, set.stderr || set.stdout);
    const r = spawnSync(process.execPath, [cli, "policy", "--list"], { encoding: "utf8", env });
    assert.equal(r.status, 0, r.stderr || r.stdout);
    assert.match(r.stdout, /\| id\s+\| ver \| rules \| default \|/);
    assert.match(r.stdout, /^\| yyng-default\s+\| 1\s+\| \d+\s+\| x/m);
    assert.match(r.stdout, /\| yyng-default\s+\| 1\s+\| 113\s+\| x/);
    assert.match(r.stdout, /cnsa-2\.0/);
    assert.doesNotMatch(r.stdout, /nist-ir8547\s+\| 2\s+\| x/);
  } finally {
    if (prev === undefined) delete process.env.YANG_PQC_CONFIG;
    else process.env.YANG_PQC_CONFIG = prev;
  }
});

test("scan without path prints usage like scan -h", () => {
  const bare = spawnSync(process.execPath, [cli, "scan"], { encoding: "utf8" });
  const help = spawnSync(process.execPath, [cli, "scan", "-h"], { encoding: "utf8" });
  assert.equal(bare.status, 0, bare.stderr || bare.stdout);
  assert.equal(help.status, 0, help.stderr || help.stdout);
  assert.equal(bare.stdout, help.stdout);
});

test("scan --path exits 0 when fixture has findings (gate is CI script)", () => {
  const fixture = resolve(dirname(fileURLToPath(import.meta.url)), "../fixtures/sample-repo");
  const r = spawnSync(process.execPath, [cli, "scan", "--path", fixture], {
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.match(r.stderr, /\[FAIL\]|Fail/);
});

test("scan rejects bare positional path", () => {
  const r = spawnSync(process.execPath, [cli, "scan", "."], { encoding: "utf8" });
  assert.notEqual(r.status, 0);
  assert.match(r.stdout, /--path/);
});

test("baseline without flags prints usage like baseline -h", () => {
  const bare = spawnSync(process.execPath, [cli, "baseline"], { encoding: "utf8" });
  const help = spawnSync(process.execPath, [cli, "baseline", "-h"], { encoding: "utf8" });
  assert.equal(bare.status, 0, bare.stderr || bare.stdout);
  assert.equal(help.status, 0, help.stderr || help.stdout);
  assert.equal(bare.stdout, help.stdout);
  assert.match(help.stdout, /Yang-PQC - CBOM \/ PQC Inventory Baseline/);
  assert.match(help.stdout, /-i, --input/);
  assert.match(help.stdout, /-o, --output/);
  assert.match(help.stdout, /yang-pqc-workspace\/baseline/);
});

test("baseline builds from scan report JSON", () => {
  const fixture = resolve(dirname(fileURLToPath(import.meta.url)), "../fixtures/sample-repo");
  const report = resolve(dirname(fileURLToPath(import.meta.url)), "../.tmp-baseline-report.json");
  const out = resolve(dirname(fileURLToPath(import.meta.url)), "../.tmp-baseline-out.json");
  const scan = spawnSync(
    process.execPath,
    [cli, "scan", "--path", fixture, "-f", "json", "-o", report],
    { encoding: "utf8" },
  );
  assert.equal(scan.status, 0, scan.stderr || scan.stdout);
  markCbomFindingsResolved(report);
  const r = spawnSync(process.execPath, [cli, "baseline", "-i", report, "-o", out], {
    encoding: "utf8",
  });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.match(r.stdout, /Wrote baseline with \d+ findings/);
});

test("baseline without -o writes under yang-pqc-workspace/baseline", () => {
  const fixture = resolve(dirname(fileURLToPath(import.meta.url)), "../fixtures/sample-repo");
  const report = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../.tmp-baseline-auto-report.json",
  );
  const scan = spawnSync(
    process.execPath,
    [cli, "scan", "--path", fixture, "-f", "json", "-o", report],
    { encoding: "utf8" },
  );
  assert.equal(scan.status, 0, scan.stderr || scan.stdout);
  markCbomFindingsResolved(report);
  const r = spawnSync(process.execPath, [cli, "baseline", "-i", report], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr || r.stdout);
  assert.match(r.stdout, /yang-pqc-workspace\/baseline\/ypqc-cbom-baseline-/);
});

test("verify without flags prints usage like verify -h", () => {
  const bare = spawnSync(process.execPath, [cli, "verify"], { encoding: "utf8" });
  const help = spawnSync(process.execPath, [cli, "verify", "-h"], { encoding: "utf8" });
  assert.equal(bare.status, 0, bare.stderr || bare.stdout);
  assert.equal(help.status, 0, help.stderr || help.stdout);
  assert.equal(bare.stdout, help.stdout);
  assert.match(help.stdout, /Yang-PQC - CBOM \/ PQC Inventory Verify/);
  assert.match(help.stdout, /-p, --path/);
  assert.match(help.stdout, /-g, --git/);
  assert.match(help.stdout, /-u, --url/);
  assert.match(help.stdout, /-b, --baseline/);
});

test("top-level -h lists commands only", () => {
  const out = run(["-h"]);
  assert.match(out, /Commands:/);
  assert.match(out, /scan/);
  assert.match(out, /policy/);
  assert.match(out, /baseline/);
  assert.match(out, /verify/);
  assert.match(out, /\bdiff\b/);
  assert.match(out, /update/);
  assert.match(out, /version/);
});
