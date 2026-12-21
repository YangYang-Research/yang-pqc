import { formatLocationUnderScanRoot } from "../scan/scan-root.js";
import type { CbomFinding, Priority } from "../types.js";

const PRI_RANK: Record<Priority, number> = { P1: 0, P2: 1, P3: 2 };
const SEV_RANK: Record<string, number> = {
  critical: 0,
  high: 1,
  medium: 2,
  low: 3,
  info: 4,
};

function clip(text: string, maxWidth: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  if (maxWidth <= 0) return "";
  if (t.length <= maxWidth) return t;
  if (maxWidth === 1) return "…";
  return `${t.slice(0, maxWidth - 1)}…`;
}

function locationCell(finding: CbomFinding, scanRoot: string): string {
  const path = formatLocationUnderScanRoot(scanRoot, finding.location.path);
  return finding.location.line != null ? `${path}:${finding.location.line}` : path;
}

function packageCell(finding: CbomFinding): string {
  const p = finding.package;
  if (!p) return "";
  return `${p.name}@${p.version}`;
}

function rowCells(finding: CbomFinding, scanRoot: string): string[] {
  return [
    finding.priority,
    finding.severity,
    locationCell(finding, scanRoot),
    finding.algorithm ?? "",
    finding.policy_violations.join("; "),
    finding.recommended.join("; "),
    packageCell(finding),
  ];
}

function sortFindings(findings: CbomFinding[]): CbomFinding[] {
  return findings.slice().sort((a, b) => {
    const pd = PRI_RANK[a.priority] - PRI_RANK[b.priority];
    if (pd !== 0) return pd;
    const sd = (SEV_RANK[a.severity] ?? 9) - (SEV_RANK[b.severity] ?? 9);
    if (sd !== 0) return sd;
    const pa = a.location.path;
    const pb = b.location.path;
    if (pa !== pb) return pa.localeCompare(pb);
    return (a.location.line ?? 0) - (b.location.line ?? 0);
  });
}

const HEADERS = [
  "Priority",
  "Severity",
  "Location",
  "Algorithm",
  "Violations",
  "Recommended",
  "Package",
] as const;

const COL_MAX = [8, 8, 64, 24, 40, 48, 28];

function columnWidths(rows: string[][]): number[] {
  return HEADERS.map((h, i) => {
    let w = h.length;
    for (const row of rows) {
      w = Math.max(w, row[i]?.length ?? 0);
    }
    return Math.min(COL_MAX[i] ?? 48, w);
  });
}

function padRow(cells: string[], widths: number[]): string {
  return cells.map((c, i) => clip(c, widths[i]!).padEnd(widths[i]!)).join("  ");
}

export function formatFindingsTable(
  findings: CbomFinding[],
  opts: { scanRoot: string; indent?: string },
): string {
  const indent = opts.indent ?? "  ";
  if (findings.length === 0) {
    return `${indent}(no findings)`;
  }

  const sorted = sortFindings(findings);
  const data = sorted.map((f) => rowCells(f, opts.scanRoot));
  const widths = columnWidths(data);
  const header = indent + padRow([...HEADERS], widths);
  const rule = indent + widths.map((w) => "─".repeat(w)).join("──");
  const body = data.map((row) => indent + padRow(row, widths));
  return [header, rule, ...body].join("\n");
}