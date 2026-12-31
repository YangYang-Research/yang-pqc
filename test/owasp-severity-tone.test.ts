import assert from "node:assert/strict";
import { test } from "node:test";
import {
  OWASP_SEVERITY_HEX,
  formatSeverityForTerminal,
  severityOwaspHex,
} from "../src/owasp-severity-tone.js";

test("severityOwaspHex maps OWASP bands", () => {
  assert.equal(severityOwaspHex("critical"), OWASP_SEVERITY_HEX.critical);
  assert.equal(severityOwaspHex("note"), OWASP_SEVERITY_HEX.info);
  assert.equal(severityOwaspHex("unknown"), undefined);
});

test("formatSeverityForTerminal is plain when NO_COLOR", () => {
  const prev = process.env.NO_COLOR;
  process.env.NO_COLOR = "1";
  try {
    assert.equal(formatSeverityForTerminal("high"), "high");
  } finally {
    if (prev === undefined) delete process.env.NO_COLOR;
    else process.env.NO_COLOR = prev;
  }
});