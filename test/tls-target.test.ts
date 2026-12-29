import assert from "node:assert/strict";
import test from "node:test";
import { parseTlsScanUrl } from "../src/scan/tls-target.js";

test("parseTlsScanUrl supports STARTTLS URL schemes", () => {
  const smtp = parseTlsScanUrl("smtp://mail.example:587");
  assert.equal(smtp.mode, "starttls-smtp");
  assert.equal(smtp.port, 587);

  const imap = parseTlsScanUrl("imap://imap.example");
  assert.equal(imap.mode, "starttls-imap");
  assert.equal(imap.port, 143);

  const pg = parseTlsScanUrl("postgresql://db.internal");
  assert.equal(pg.mode, "starttls-postgres");
  assert.equal(pg.port, 5432);

  const smtps = parseTlsScanUrl("smtps://mail.example");
  assert.equal(smtps.mode, "direct");
  assert.equal(smtps.port, 465);
});