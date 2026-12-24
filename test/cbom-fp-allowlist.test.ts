import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { bundledPolicyDir } from "../src/paths.js";
import { runScan } from "../src/scan/index.js";

process.env.YANG_PQC_POLICY_DIR = bundledPolicyDir();

test("scan drops fingerprint, vendor-name, and error-string hash hits", async () => {
  const dir = mkdtempSync(join(tmpdir(), "yang-pqc-fp-"));
  mkdirSync(join(dir, "xml"));
  writeFileSync(
    join(dir, "xml", "network_security_config.xml"),
    '<pin digest="SHA-256">fGqrJ+oy+ungPfVoBu+W+E1He+iGUEshYd4NhXupcIU=</pin>\n',
  );
  writeFileSync(
    join(dir, "config.json"),
    '{ "ms1AdobePk": "sha256/Kt55EfWJDARhQAUrtc0+F3Ku1eSg5RlWx00OuTqQpFQ=" }\n',
  );
  writeFileSync(
    join(dir, "keystore.properties"),
    "SHA1=58:63:C0:6A:B4:C7:68:DF:9D:2B:B3:4D:00:B5:C8:59:85:2F:D6:4C\nSHA256=AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99:AA:BB:CC:DD:EE:FF:00:11:22:33:44:55:66:77:88:99\n",
  );
  writeFileSync(
    join(dir, "values.yaml"),
    "COMMON_NAME_VENDOR: ONE-CA SHA-256,FastCA SHA-256,NC-CA SHA-256\nhash_algorithm: SHA-256\n",
  );
  writeFileSync(join(dir, "common.yaml"), "description: Base64(ECDSA SHA-256 DER)\n");
  writeFileSync(
    join(dir, "Signing.java"),
    [
      'byte[] hash = MessageDigest.getInstance("SHA-256").digest(data);',
      'throw new IllegalStateException("SHA-256 not available", e);',
      'Signature.getInstance("SHA256withECDSA");',
      "",
    ].join("\n"),
  );

  const result = await runScan({ root: dir, policyPack: "yyng-default" });
  const ids = (path: string) =>
    result.findings.filter((f) => f.location.path === path).map((f) => `${f.rule_id}:${f.location.line}`);

  assert.equal(
    result.findings.some((f) => f.location.path === "xml/network_security_config.xml" && /sha256|SHA-256/i.test(f.rule_id + (f.algorithm ?? ""))),
    true,
  );
  assert.equal(
    result.findings.some((f) => f.location.path === "config.json" && /sha256|SHA-256/i.test(f.rule_id + (f.algorithm ?? ""))),
    true,
  );
  assert.deepEqual(ids("keystore.properties"), []);
  assert.equal(
    result.findings.some((f) => f.location.path === "common.yaml" && /ecdsa|ec-pk|p256/i.test(f.rule_id)),
    true,
  );
  assert.equal(
    result.findings.some((f) => f.location.path === "common.yaml" && /sha256|SHA-256/i.test(f.rule_id + (f.algorithm ?? ""))),
    true,
  );
  assert.equal(
    result.findings.some((f) => f.location.path === "values.yaml" && f.location.line === 1),
    false,
  );
  assert.equal(
    result.findings.some((f) => f.location.path === "values.yaml" && f.location.line === 2 && /sha256|SHA-256/i.test(f.rule_id + (f.algorithm ?? ""))),
    true,
  );
  assert.equal(
    result.findings.some((f) => f.location.path === "Signing.java" && f.location.line === 2),
    false,
  );
  assert.equal(
    result.findings.some(
      (f) => f.location.path === "Signing.java" && f.location.line === 1 && /sha256|SHA-256|android-jvm/i.test(f.rule_id),
    ),
    true,
  );
  assert.equal(
    result.findings.some((f) => f.location.path === "Signing.java" && /ecdsa|ec-pk|p256/i.test(f.rule_id)),
    true,
  );
});
