import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import {
  POLICY_MANIFEST_FILENAME,
  renderPolicyManifest,
} from "../src/policy/manifest.js";
import { syncPolicyFromGitHub } from "../src/policy/sync-from-github.js";
import { installMockGithubPolicyFetch, MOCK_UPSTREAM_SHA } from "./github-policy-fetch-mock.js";

function sha384(text: string): string {
  return createHash("sha384").update(text).digest("hex");
}

test("syncPolicyFromGitHub skips install when local policy matches remote", async (t) => {
  const dest = mkdtempSync(join(tmpdir(), "ypqc-policy-skip-"));
  t.after(() => rmSync(dest, { recursive: true, force: true }));

  const packBody = "id: yyng-default\nversion: 1\nrules: []\n";
  const manifest = {
    version: 1 as const,
    files: [
      {
        path: "packs/yyng-default.yaml",
        version: 1,
        sha384: sha384(packBody),
        bytes: Buffer.byteLength(packBody),
      },
    ],
  };

  mkdirSync(join(dest, "packs"), { recursive: true });
  writeFileSync(join(dest, POLICY_MANIFEST_FILENAME), renderPolicyManifest(manifest));
  writeFileSync(join(dest, "packs/yyng-default.yaml"), packBody);

  let blobFetches = 0;
  const restoreFetch = installMockGithubPolicyFetch((url) => {
    if (url.includes(`/${MOCK_UPSTREAM_SHA}/`) && url.endsWith(`policy/${POLICY_MANIFEST_FILENAME}`)) {
      return new Response(JSON.stringify(manifest), { status: 200 });
    }
    blobFetches++;
    return new Response("unexpected", { status: 500 });
  });

  try {
    const result = await syncPolicyFromGitHub({ destDir: dest });
    assert.equal(result.unchanged, true);
    assert.equal(blobFetches, 0);
  } finally {
    restoreFetch();
  }
});