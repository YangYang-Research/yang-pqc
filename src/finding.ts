import type { CbomFinding, FindingWorkflowStatus } from "./types.js";

/** Initial workflow status for every exported scan finding (Studio may change after upload). */
export const FINDING_STATUS_OPEN: FindingWorkflowStatus = "open";

export function openFinding(
  base: Omit<CbomFinding, "status" | "found"> & { found?: string },
): CbomFinding {
  return {
    ...base,
    found: base.found ?? new Date().toISOString(),
    status: FINDING_STATUS_OPEN,
  };
}