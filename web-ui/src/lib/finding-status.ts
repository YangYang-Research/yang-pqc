export const FINDING_WORKFLOW_STATUS_OPTIONS = [
  { value: "open", label: "Open" },
  { value: "in_progress", label: "In Progress" },
  { value: "resolved", label: "Resolved" },
  { value: "accepted_risk", label: "Accepted risk" },
  { value: "false_positive", label: "False positive" },
  { value: "compliant", label: "Compliant" },
] as const;

export type FindingWorkflowStatusValue =
  (typeof FINDING_WORKFLOW_STATUS_OPTIONS)[number]["value"];

const LABEL_BY_VALUE = new Map(
  FINDING_WORKFLOW_STATUS_OPTIONS.map((option) => [option.value, option.label]),
);

export function normalizeFindingStatus(raw: string): FindingWorkflowStatusValue {
  const hit = FINDING_WORKFLOW_STATUS_OPTIONS.find((option) => option.value === raw);
  return hit?.value ?? "open";
}

export function findingStatusLabel(raw: string): string {
  const key = normalizeFindingStatus(raw);
  return LABEL_BY_VALUE.get(key) ?? raw;
}