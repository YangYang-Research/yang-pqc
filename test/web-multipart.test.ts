import assert from "node:assert/strict";
import { Readable } from "node:stream";
import test from "node:test";
import {
  pickNewVersionOfScan,
  pickProjectId,
  readMultipartForm,
} from "../src/web/multipart.js";

function multipartRequest(body: string, boundary = "testboundary"): import("node:http").IncomingMessage {
  const req = Readable.from([Buffer.from(body)]) as import("node:http").IncomingMessage;
  req.headers = {
    "content-type": `multipart/form-data; boundary=${boundary}`,
  };
  return req;
}

test("readMultipartForm extracts projectId and file", async () => {
  const boundary = "BOUND";
  const json = '{"schema_version":1}';
  const body =
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="projectId"\r\n\r\n` +
    `abc-123\r\n` +
    `--${boundary}\r\n` +
    `Content-Disposition: form-data; name="file"; filename="scan.json"\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${json}\r\n` +
    `--${boundary}--\r\n`;

  const form = await readMultipartForm(multipartRequest(body, boundary));
  assert.equal(pickProjectId(form.fields), "abc-123");
  assert.ok(form.files.file);
  assert.equal(form.files.file!.filename, "scan.json");
  assert.equal(form.files.file!.data.toString("utf8"), json);
});

test("pickProjectId accepts aliases", () => {
  assert.equal(pickProjectId({ project_id: "a" }), "a");
  assert.equal(pickProjectId({ projectid: "b" }), "b");
});

test("pickNewVersionOfScan accepts aliases", () => {
  assert.equal(pickNewVersionOfScan({ newVersionOfScan: "s1" }), "s1");
  assert.equal(pickNewVersionOfScan({ new_version_of_scan: "s2" }), "s2");
  assert.equal(pickNewVersionOfScan({ newVersionOfReportId: "r1" }), "r1");
});