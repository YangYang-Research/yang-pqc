import { displaySeverity, isSeverity } from "../severity.js";
import type { Priority, Severity } from "../types.js";

export const PORTFOLIO_SEVERITY_ORDER = [
  "critical",
  "high",
  "medium",
  "low",
  "info",
] as const;

export type PortfolioSeverityKey = (typeof PORTFOLIO_SEVERITY_ORDER)[number];

export type PortfolioSeverityCounts = Record<PortfolioSeverityKey, number>;

export const EMPTY_PORTFOLIO_SEVERITY: PortfolioSeverityCounts = {
  critical: 0,
  high: 0,
  medium: 0,
  low: 0,
  info: 0,
};

export type PortfolioFindingSeverityFields = {
  priority: Priority;
  severity: string;
};

function severityBucket(priority: Priority, severityRaw: string): PortfolioSeverityKey {
  const raw = severityRaw.trim().toLowerCase();
  if (raw === "note" || raw === "none") return "info";
  const parsed: Severity = isSeverity(raw) ? raw : "info";
  const shown = displaySeverity(parsed, priority);
  if (shown === "none") return "info";
  if (PORTFOLIO_SEVERITY_ORDER.includes(shown as PortfolioSeverityKey)) {
    return shown as PortfolioSeverityKey;
  }
  return "info";
}

export function aggregateDedupedBySeverity(
  rows: PortfolioFindingSeverityFields[],
): PortfolioSeverityCounts {
  const by = { ...EMPTY_PORTFOLIO_SEVERITY };
  for (const row of rows) {
    const key = severityBucket(row.priority, row.severity);
    by[key] += 1;
  }
  return by;
}

export function aggregateDedupedByProjectSeverity(
  rows: (PortfolioFindingSeverityFields & { project_id: string })[],
): Map<string, PortfolioSeverityCounts> {
  const map = new Map<string, PortfolioSeverityCounts>();
  for (const row of rows) {
    let by = map.get(row.project_id);
    if (!by) {
      by = { ...EMPTY_PORTFOLIO_SEVERITY };
      map.set(row.project_id, by);
    }
    const key = severityBucket(row.priority, row.severity);
    by[key] += 1;
  }
  return map;
}