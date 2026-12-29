import assert from "node:assert/strict";
import test from "node:test";
import { classifyPqOfferProbe, parseOpenSslBriefOutput } from "../src/scan/tls-pq-offer.js";

test("parseOpenSslBriefOutput reads cipher and protocol", () => {
  const out = parseOpenSslBriefOutput(
    "CONNECTION ESTABLISHED\nProtocol version: TLSv1.3\nCipher: TLS_AES_128_GCM_SHA256\n",
    "",
  );
  assert.equal(out.established, true);
  assert.equal(out.protocol, "TLSv1.3");
  assert.equal(out.cipher, "TLS_AES_128_GCM_SHA256");
});

test("classifyPqOfferProbe detects hybrid cipher", () => {
  const r = classifyPqOfferProbe(
    "X25519MLKEM768",
    { established: true, cipher: "TLS_AES_256_GCM_SHA384:EXPERIMENTAL-X25519MLKEM768", protocol: "TLSv1.3" },
    undefined,
  );
  assert.equal(r.status, "hybrid_negotiated");
});