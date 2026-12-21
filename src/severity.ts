import type { Priority, Severity } from "./types.js";

type LegacySeverity = Severity | "error" | "warning";

/** Map policy severities; accepts legacy error/warning from old packs. */
export function normalizeSeverity(severity: LegacySeverity | undefined, priority: Priority): Severity {
  if (severity === "error") return priority === "P1" ? "critical" : "high";
  if (severity === "warning") return priority === "P1" ? "high" : "medium";
  if (
    severity === "info" ||
    severity === "low" ||
    severity === "medium" ||
    severity === "high" ||
    severity === "critical"
  ) {
    return severity;
  }
  if (priority === "P1") return "high";
  if (priority === "P2") return "medium";
  return "info";
}

export function sarifLevel(severity: Severity): string {
  switch (severity) {
    case "critical":
    case "high":
      return "error";
    case "medium":
    case "low":
      return "warning";
    default:
      return "note";
  }
}