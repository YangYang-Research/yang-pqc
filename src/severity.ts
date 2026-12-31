import type { Priority, Severity } from "./types.js";

const SEVERITIES: Severity[] = ["critical", "high", "medium", "low", "info", "none"];

export function isSeverity(value: string): value is Severity {
  return (SEVERITIES as string[]).includes(value);
}

/** Normalize rule `severity` from policy packs; fallback only when field omitted. */
export function normalizeSeverity(severity: Severity | undefined, priority: Priority): Severity {
  if (priority === "P5") return "info";
  if (severity === "none") return "info";
  if (severity && isSeverity(severity)) return severity;
  if (priority === "P1") return "high";
  if (priority === "P2") return "medium";
  return "info";
}

/** UI / export: P5 inventory is always info; drop legacy `none`. */
export function displaySeverity(severity: Severity, priority?: Priority): Severity {
  if (priority === "P5" || severity === "none") return "info";
  return severity;
}

export function sarifLevel(severity: Severity): string {
  switch (displaySeverity(severity)) {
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