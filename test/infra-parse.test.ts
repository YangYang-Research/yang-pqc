import assert from "node:assert/strict";
import test from "node:test";
import {
  parseApacheConf,
  parseJavaTls,
  parseNginxConf,
} from "../src/scan/infra/parse.js";

test("parseNginxConf extracts ssl_protocols", () => {
  const d = parseNginxConf(
    "nginx/nginx.conf",
  `server {
    ssl_protocols TLSv1 TLSv1.1 TLSv1.2;
  }`,
  );
  assert.equal(d.length, 1);
  assert.equal(d[0]!.directive, "ssl_protocols");
  assert.ok(d[0]!.value.includes("TLSv1.1"));
});

test("parseApacheConf extracts SSLProtocol", () => {
  const d = parseApacheConf("httpd.conf", "SSLProtocol all -SSLv2 -SSLv3\n");
  assert.equal(d[0]!.directive, "SSLProtocol");
});

test("parseJavaTls extracts jdk.tls properties", () => {
  const d = parseJavaTls(
    "conf/java.security",
    "jdk.tls.disabledAlgorithms=SSLv3, TLSv1, TLSv1.1, RC4\n",
  );
  assert.equal(d[0]!.directive, "jdk.tls.disabledAlgorithms");
});