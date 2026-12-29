import assert from "node:assert/strict";
import { writeFileSync, mkdtempSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import test from "node:test";
import { loadPolicyPack } from "../src/policy/load.js";
import { findingsFromTlsLogFile } from "../src/scan/tls-log.js";

test("findingsFromTlsLogFile parses ssl_curve lines", () => {
  const dir = mkdtempSync(join(tmpdir(), "ypqc-tlslog-"));
  const log = join(dir, "session.log");
  writeFileSync(
    log,
    `SSL-Session:
    Protocol  : TLSv1.2
    Cipher    : ECDHE-RSA-AES128-GCM-SHA256
    ssl_curve: X25519
`,
  );
  const { rules } = loadPolicyPack("yyng-default");
  const hits = findingsFromTlsLogFile(log, rules);
  assert.ok(hits.length > 0, "expected TLS policy hits from log");
});