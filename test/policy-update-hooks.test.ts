import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { POLICY_MANIFEST_FILENAME } from "../src/policy/manifest.js";
import type { PolicySyncPhase } from "../src/policy/sync-from-github.js";
import { syncPolicyFromGitHub } from "../src/policy/sync-from-github.js";
import { installMockGithubPolicyFetch, MOCK_UPSTREAM_SHA } from "./github-policy-fetch-mock.js";

function sha384(text: string): string {
  return createHash("sha384").update(text).digest("hex");
}

test("syncPolicyFromGitHub invokes progress hooks in order", async (t) => {
  const dest = mkdtempSync(join(tmpdir(), "ypqc-policy-hooks-"));
  t.after(() => rmSync(dest, { recursive: true, force: true }));

  const started: PolicySyncPhase[] = [];
  const done: PolicySyncPhase[] = [];
  const body = "id: a\nrules: []\n";
  const manifest = {
    version: 1,
    files: [{ path: "packs/a.yaml", version: 1, sha384: sha384(body), bytes: body.length }],
  };

  const restoreFetch = installMockGithubPolicyFetch((url) => {
    if (url.includes(`/${MOCK_UPSTREAM_SHA}/`) && url.endsWith(`policy/${POLICY_MANIFEST_FILENAME}`)) {
      return new Response(JSON.stringify(manifest), { status: 200 });
    }
    return new Response(body, { status: 200 });
  });

  try {
    await syncPolicyFromGitHub({
      destDir: dest,
      hooks: {
        onPhaseStart: (p) => started.push(p),
        onPhaseDone: (p) => done.push(p),
      },
    });
    assert.deepEqual(started, ["resolve-manifest", "install"]);
    assert.deepEqual(done, ["resolve-manifest", "install"]);
  } finally {
    restoreFetch();
  }
});