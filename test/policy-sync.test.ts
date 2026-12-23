import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { POLICY_MANIFEST_FILENAME } from "../src/policy/manifest.js";
import { syncPolicyFromGitHub } from "../src/policy/sync-from-github.js";
import { installMockGithubPolicyFetch, MOCK_UPSTREAM_SHA } from "./github-policy-fetch-mock.js";

function sha384(text: string): string {
  return createHash("sha384").update(text).digest("hex");
}

test("syncPolicyFromGitHub writes policy tree from policy.manifest", async (t) => {
  const dest = mkdtempSync(join(tmpdir(), "ypqc-policy-sync-"));
  t.after(() => rmSync(dest, { recursive: true, force: true }));

  const prevPolicyDir = process.env.YANG_PQC_POLICY_DIR;
  process.env.YANG_PQC_POLICY_DIR = dest;
  t.after(() => {
    if (prevPolicyDir === undefined) delete process.env.YANG_PQC_POLICY_DIR;
    else process.env.YANG_PQC_POLICY_DIR = prevPolicyDir;
  });

  const packBody = "id: yyng-default\nrules: []\n";
  const catalogBody = "version: 1\npackages: []\n";
  const manifest = {
    version: 1,
    files: [
      {
        path: "packs/yyng-default.yaml",
        version: 1,
        sha384: sha384(packBody),
        bytes: packBody.length,
      },
      {
        path: "dependency-catalog.yaml",
        version: 1,
        sha384: sha384(catalogBody),
        bytes: catalogBody.length,
      },
    ],
  };

  const restoreFetch = installMockGithubPolicyFetch((url) => {
    if (url.includes(`/${MOCK_UPSTREAM_SHA}/`) && url.endsWith(`policy/${POLICY_MANIFEST_FILENAME}`)) {
      return new Response(JSON.stringify(manifest), { status: 200 });
    }
    if (url.endsWith("packs/yyng-default.yaml")) {
      return new Response(packBody, { status: 200 });
    }
    if (url.endsWith("dependency-catalog.yaml")) {
      return new Response(catalogBody, { status: 200 });
    }
    return undefined;
  });

  try {
    const result = await syncPolicyFromGitHub({
      repo: "YangYang-Research/yang-pqc",
      branch: "main",
      destDir: dest,
    });
    assert.equal(result.files.length, 2);
    assert.ok(result.files.includes("packs/yyng-default.yaml"));
    assert.equal(result.activePolicyDir, dest);
    const pack = readFileSync(join(dest, "packs/yyng-default.yaml"), "utf8");
    assert.match(pack, /id: yyng-default/);
    assert.ok(readFileSync(join(dest, POLICY_MANIFEST_FILENAME), "utf8").includes("yyng-default"));
  } finally {
    restoreFetch();
  }
});