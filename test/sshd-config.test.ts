import assert from "node:assert/strict";
import test from "node:test";
import { loadPolicyPack } from "../src/policy/load.js";
import { findingsFromSshdConfigText } from "../src/scan/sshd-config.js";

test("findingsFromSshdConfigText flags weak KexAlgorithms", () => {
  const { rules } = loadPolicyPack("yyng-default");
  const text = `
# test
KexAlgorithms curve25519-sha256,ecdh-sha2-nistp256
Ciphers chacha20-poly1305@openssh.com
`;
  const hits = findingsFromSshdConfigText("etc/ssh/sshd_config", text, rules);
  assert.ok(
    hits.some((h) => h.location.line === 3 && h.algorithm?.includes("nistp256")),
    hits.map((h) => `${h.rule_id}:${h.algorithm}`).join(","),
  );
});