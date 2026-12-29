import assert from "node:assert/strict";
import test from "node:test";
import { bundledPolicyDir } from "../src/paths.js";
import { loadPolicyPack } from "../src/policy/load.js";
import { buildPatternIndex, rulesMatchingLine } from "../src/scan/pattern-index.js";

test("yyng-lib-crypto rules match library markers", () => {
  process.env.YANG_PQC_POLICY_DIR = bundledPolicyDir();
  const { rules } = loadPolicyPack("yyng-lib-crypto");
  const lib = rules.filter((r) => r.category === "crypto_lib");
  assert.ok(lib.length >= 8, `expected lib rules, got ${lib.length}`);
  const { entries } = buildPatternIndex(lib);
  const samples: [string, string][] = [
    ["EVP_sha256(x)", "lib-openssl-evp-legacy"],
    ["rustls::ClientConfig::builder()", "lib-rustls-classical"],
    ["rustls_post_quantum::default_provider()", "lib-rustls-pq"],
    ["import { ml_kem768 } from '@noble/post-quantum'", "lib-noble-post-quantum"],
    ["OQS_SIG_alg_dilithium_3", "lib-liboqs"],
    ["import \"crypto/tls\"", "lib-go-crypto-tls"],
  ];
  for (const [line, expectId] of samples) {
    const hits = rulesMatchingLine(line, entries).map((r) => r.id);
    assert.ok(hits.includes(expectId), `${line} -> ${hits.join(",")}`);
  }
});