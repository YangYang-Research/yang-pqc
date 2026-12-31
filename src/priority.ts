import type { CbomFinding, Priority } from "./types.js";
import { isComplianceTrackingFinding } from "./scan/compliance-tracking.js";

/** P1 Critical → P5 Compliant / PQC inventory. */
export const PRIORITY_ORDER: Priority[] = ["P1", "P2", "P3", "P4", "P5"];

export const PRIORITY_LABEL: Record<Priority, string> = {
  P1: "Critical",
  P2: "High",
  P3: "Medium",
  P4: "Low",
  P5: "Compliant",
};

const PRIORITY_RANK: Record<Priority, number> = {
  P1: 0,
  P2: 1,
  P3: 2,
  P4: 3,
  P5: 4,
};

export function priorityRank(p: Priority): number {
  return PRIORITY_RANK[p];
}

export function isPriority(value: string): value is Priority {
  return (PRIORITY_ORDER as string[]).includes(value);
}

export function parsePriority(raw: string | undefined | null): Priority | undefined {
  const p = raw?.trim().toUpperCase();
  if (p && isPriority(p)) return p;
  return undefined;
}

/** Pack rule priority (+ compliant inventory → P5). */
export function canonicalPriorityFromFinding(f: CbomFinding): Priority {
  if (isComplianceTrackingFinding(f) || f.status === "compliant") return "P5";
  return parsePriority(f.priority) ?? "P3";
}

export function emptyByPriority(): Record<Priority, number> {
  return { P1: 0, P2: 0, P3: 0, P4: 0, P5: 0 };
}