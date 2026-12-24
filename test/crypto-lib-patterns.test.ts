import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { bundledPolicyDir } from "../src/paths.js";
import { runScan } from "../src/scan/index.js";

process.env.YANG_PQC_POLICY_DIR = bundledPolicyDir();

test("compliance scan catches popular crypto library hash calls", async () => {
  const dir = mkdtempSync(join(tmpdir(), "yang-pqc-libs-"));
  const samples: Record<string, string> = {
    "hash.py": "import hashlib\nhashlib.sha256(secret).hexdigest()\n",
    "hash.go": "package main\nimport \"crypto/sha256\"\nfunc h(b []byte) { sha256.Sum256(b) }\n",
    "hash.rs": "fn h() { let _ = Sha256::digest(b\"x\"); }\n",
    "Hash.cs": "var h = SHA256.Create();\n",
    "hash.rb": "Digest::SHA256.hexdigest(secret)\n",
    "hash.php": "<?php hash('sha256', $secret);\n",
    "hash.dart": "sha256.convert(secret);\n",
    "hash.c": "EVP_sha256();\n",
    "weak.py": "import hashlib\nhashlib.md5(secret).hexdigest()\n",
    "mac.py": "import hmac, hashlib\nhmac.new(key, secret, hashlib.sha256)\n",
  };
  for (const [name, body] of Object.entries(samples)) {
    writeFileSync(join(dir, name), body);
  }

  const result = await runScan({ root: dir, policyPack: "yyng-pqc-compliance" });
  const byPath = new Map(result.findings.map((f) => [f.location.path, f.rule_id]));

  for (const name of ["hash.py", "hash.go", "hash.rs", "Hash.cs", "hash.rb", "hash.php", "hash.dart", "hash.c"]) {
    assert.equal(byPath.get(name), "hash-sha256-internal", name);
  }
  assert.equal(byPath.get("weak.py"), "md5-sha1");
  assert.equal(byPath.get("mac.py"), "hmac-sha256-internal");
});
