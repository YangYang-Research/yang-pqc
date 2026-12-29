import assert from "node:assert/strict";
import test from "node:test";
import { parseServerKexInitPayload } from "../src/scan/ssh-wire.js";

test("parseServerKexInitPayload reads kex_algorithms", () => {
  const cookie = Buffer.alloc(16, 0);
  const kexList = Buffer.from("curve25519-sha256,ecdh-sha2-nistp256,mlkem768x25519-sha256");
  const kexName = Buffer.alloc(4 + kexList.length);
  kexName.writeUInt32BE(kexList.length, 0);
  kexList.copy(kexName, 4);
  const payload = Buffer.concat([Buffer.from([20]), cookie, kexName]);
  const names = parseServerKexInitPayload(payload);
  assert.deepEqual(names, [
    "curve25519-sha256",
    "ecdh-sha2-nistp256",
    "mlkem768x25519-sha256",
  ]);
});