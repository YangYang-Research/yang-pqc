import type { CbomFinding, FindingWorkflowStatus } from "./types.js";
import { summarizeFindingAlgorithm } from "./scan/algorithm-label.js";

/** Initial workflow status for every exported scan finding (Studio may change after upload). */
export const FINDING_STATUS_OPEN: FindingWorkflowStatus = "open";

export function openFinding(
  base: Omit<CbomFinding, "status" | "found"> & { found?: string },
): CbomFinding {
  const algorithm =
    base.algorithm !== undefined && base.algorithm !== ""
      ? summarizeFindingAlgorithm(base.algorithm)
      : base.algorithm;
  return {
    ...base,
    algorithm,
    found: base.found ?? new Date().toISOString(),
    status: FINDING_STATUS_OPEN,
  };
}