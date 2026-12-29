import type { FindingWorkflowStatusValue } from "@/lib/finding-status";

export type FindingWorkflowPatch = {
  status: FindingWorkflowStatusValue;
  workflow_note?: string | null;
  accepted_risk_expires_at?: string | null;
};