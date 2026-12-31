import type { PqcLabel } from "../types.js";

export const PQC_LABEL_ORDER: PqcLabel[] = [
  "vulnerable",
  "unresolved",
  "review",
  "inconclusive",
  "pqc_ready",
];

export const EMPTY_BY_PQC_LABEL: Record<PqcLabel, number> = {
  vulnerable: 0,
  unresolved: 0,
  review: 0,
  inconclusive: 0,
  pqc_ready: 0,
};

export type PortfolioFindingLabelFields = {
  priority: string;
  status: string;
  rule_id: string;
  pqc_label: string | null;
};

function isPqcLabel(value: string): value is PqcLabel {
  return (PQC_LABEL_ORDER as string[]).includes(value);
}

function isPqcReadyRow(row: PortfolioFindingLabelFields): boolean {
  if (row.priority.trim().toUpperCase() === "P5") return true;
  const rid = row.rule_id.trim().toLowerCase();
  if (rid.startsWith("inv-") || rid.startsWith("ast.inv-")) return true;
  return row.status.trim().toLowerCase() === "compliant";
}

/** Aligns with web-ui `normalizePqcLabelFromFinding`. */
export function portfolioPqcLabelFromRow(row: PortfolioFindingLabelFields): PqcLabel {
  if (isPqcReadyRow(row)) return "pqc_ready";
  const raw = row.pqc_label?.trim().toLowerCase();
  if (raw && isPqcLabel(raw) && raw !== "pqc_ready") return raw;
  return "unresolved";
}

export function aggregateDedupedByPqcLabel(
  rows: PortfolioFindingLabelFields[],
): Record<PqcLabel, number> {
  const by = { ...EMPTY_BY_PQC_LABEL };
  for (const row of rows) {
    const label = portfolioPqcLabelFromRow(row);
    by[label] += 1;
  }
  return by;
}