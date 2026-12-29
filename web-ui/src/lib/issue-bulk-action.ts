import type { FindingWorkflowStatusValue } from "@/lib/finding-status";

export type IssueListBulkAction =
  | {
      kind: "status";
      status: FindingWorkflowStatusValue;
      accepted_risk_expires_at?: string | null;
    }
  | { kind: "comment"; workflow_note: string }
  | { kind: "delete" };