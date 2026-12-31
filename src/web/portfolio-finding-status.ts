import type { FindingWorkflowStatus } from "../types.js";
import { isFindingWorkflowStatus } from "./finding-status.js";

export const EMPTY_BY_FINDING_STATUS: Record<FindingWorkflowStatus, number> = {
  open: 0,
  in_progress: 0,
  resolved: 0,
  accepted_risk: 0,
  false_positive: 0,
  compliant: 0,
};

export function normalizePortfolioFindingStatus(raw: string): FindingWorkflowStatus {
  const key = raw.trim();
  if (isFindingWorkflowStatus(key)) return key;
  return "open";
}

export function aggregateDedupedByFindingStatus(
  rows: { status: string }[],
): Record<FindingWorkflowStatus, number> {
  const by = { ...EMPTY_BY_FINDING_STATUS };
  for (const row of rows) {
    by[normalizePortfolioFindingStatus(row.status)] += 1;
  }
  return by;
}