import { normalizeFindingStatus } from "@/lib/finding-status";

export const PRIORITY_FILTER_ORDER = ["P1", "P2", "P3", "P4", "P5"] as const;

export type WorkflowPriority = (typeof PRIORITY_FILTER_ORDER)[number];

const PRIORITY_LABEL: Record<WorkflowPriority, string> = {
  P1: "Critical",
  P2: "High",
  P3: "Medium",
  P4: "Low",
  P5: "Compliant",
};

export function priorityFilterLabel(value: string): string {
  const key = value.trim().toUpperCase();
  if (key in PRIORITY_LABEL) return `${key} · ${PRIORITY_LABEL[key as WorkflowPriority]}`;
  return value;
}

/** Stored priority from report (compliant inventory → P5 when pack row incomplete). */
export function displayPriorityForFinding(f: {
  priority: string;
  severity: string;
  status: string;
  rule_id?: string | null;
}): string {
  const raw = f.priority?.trim().toUpperCase();
  if (PRIORITY_FILTER_ORDER.includes(raw as WorkflowPriority)) return raw;
  if (
    normalizeFindingStatus(f.status) === "compliant" ||
    f.rule_id?.trim().toLowerCase().startsWith("inv-")
  ) {
    return "P5";
  }
  return raw || "—";
}