import assert from "node:assert/strict";
import test from "node:test";
import { mergeWorkflowIntoDetailJson } from "../src/web/finding-workflow-detail.js";

test("mergeWorkflowIntoDetailJson stores note and expiration for accepted risk", () => {
  const out = mergeWorkflowIntoDetailJson(
    JSON.stringify({ playbook: { summary: "x" } }),
    {
      status: "accepted_risk",
      workflow_note: "  timed waiver ",
      accepted_risk_expires_at: "2027-01-15",
    },
  );
  const detail = JSON.parse(out!) as {
    playbook: { summary: string };
    workflow: { note: string; accepted_risk_expires_at: string };
  };
  assert.equal(detail.playbook.summary, "x");
  assert.equal(detail.workflow.note, "timed waiver");
  assert.equal(detail.workflow.accepted_risk_expires_at, "2027-01-15");
});

test("mergeWorkflowIntoDetailJson drops expiration when leaving accepted risk", () => {
  const out = mergeWorkflowIntoDetailJson(
    JSON.stringify({
      workflow: { note: "keep", accepted_risk_expires_at: "2027-01-15" },
    }),
    { status: "open" },
  );
  const detail = JSON.parse(out!) as { workflow: { note: string } };
  assert.equal(detail.workflow.note, "keep");
  assert.equal("accepted_risk_expires_at" in detail.workflow, false);
});