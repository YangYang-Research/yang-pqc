import type { FindingWorkflowStatus } from "../types.js";
import {
  mergeWorkflowIntoDetailJson,
  type FindingWorkflowPatchBody,
} from "./finding-workflow-detail.js";

export const FINDING_WORKFLOW_STATUSES: readonly FindingWorkflowStatus[] = [
  "open",
  "in_progress",
  "resolved",
  "accepted_risk",
  "false_positive",
  "compliant",
];

const SET = new Set<string>(FINDING_WORKFLOW_STATUSES);

export function isFindingWorkflowStatus(value: string): value is FindingWorkflowStatus {
  return SET.has(value);
}

export function updateFindingWorkflow(
  db: import("node:sqlite").DatabaseSync,
  reportId: string,
  findingId: string,
  patch: FindingWorkflowPatchBody,
): boolean {
  const row = db
    .prepare(
      `SELECT detail_json FROM ypqc_cbom_findings WHERE report_id = ? AND finding_id = ?`,
    )
    .get(reportId, findingId) as { detail_json: string | null } | undefined;
  if (!row) return false;
  const detailJson = mergeWorkflowIntoDetailJson(row.detail_json, patch);
  const result = db
    .prepare(
      `UPDATE ypqc_cbom_findings SET status = ?, detail_json = ?
       WHERE report_id = ? AND finding_id = ?`,
    )
    .run(patch.status, detailJson, reportId, findingId);
  return result.changes > 0;
}

export function updateFindingWorkflowStatus(
  db: import("node:sqlite").DatabaseSync,
  reportId: string,
  findingId: string,
  status: FindingWorkflowStatus,
): boolean {
  return updateFindingWorkflow(db, reportId, findingId, { status });
}