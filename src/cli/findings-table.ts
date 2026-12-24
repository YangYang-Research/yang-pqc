import { formatLocationUnderScanRoot } from "../scan/scan-root.js";
import type { CbomFinding, FindingBaselineAnnotation, Priority, Severity } from "../types.js";

const COLOR =
  process.stderr.isTTY && !process.env.NO_COLOR
    ? {
        reset: "\x1b[0m",
        bold: "\x1b[1m",
        dim: "\x1b[2m",
        red: "\x1b[31m",
        green: "\x1b[32m",
        yellow: "\x1b[33m",
        cyan: "\x1b[36m",
      }
    : null;

function colorSeverity(severity: string): string {
  if (!COLOR) return severity;
  switch (severity as Severity) {
    case "critical":
      return `${COLOR.red}${COLOR.bold}${severity}${COLOR.reset}`;
    case "high":
      return `${COLOR.red}${severity}${COLOR.reset}`;
    case "medium":
      return `${COLOR.yellow}${severity}${COLOR.reset}`;
    case "low":
      return `${COLOR.dim}${severity}${COLOR.reset}`;
    case "info":
      return `${COLOR.cyan}${severity}${COLOR.reset}`;
    default:
      return severity;
  }
}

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

function policiesCell(finding: CbomFinding): string {
  if (finding.policies?.length) return finding.policies.join(", ");
  return "";
}

function rowCells(
  finding: CbomFinding,
  scanRoot: string,
  includePackage: boolean,
  includePolicies: boolean,
): string[] {
  const cells = [
    finding.priority,
    finding.severity,
    locationCell(finding, scanRoot),
    finding.algorithm ?? "",
  ];
  if (includePolicies) cells.push(policiesCell(finding));
  cells.push(finding.policy_violations.join("; "), finding.recommended.join("; "));
  if (includePackage) cells.push(packageCell(finding));
  return cells;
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

const BASE_HEADERS = [
  "Priority",
  "Severity",
  "Location",
  "Algorithm",
  "Violations",
  "Recommended",
] as const;

const BASE_COL_MAX = [8, 8, 64, 24, 40, 48];
const POLICIES_HEADER = "Policies";
const POLICIES_COL_MAX = 40;

function tableHeaders(includePackage: boolean, includePolicies: boolean): readonly string[] {
  if (!includePolicies) {
    return includePackage ? [...BASE_HEADERS, "Package"] : BASE_HEADERS;
  }
  const mid = ["Priority", "Severity", "Location", "Algorithm", POLICIES_HEADER, "Violations", "Recommended"] as const;
  return includePackage ? [...mid, "Package"] : mid;
}

function columnWidths(headers: readonly string[], rows: string[][]): number[] {
  const withPolicies = headers.includes(POLICIES_HEADER);
  const withPackage = headers.includes("Package");
  const colMax = withPolicies
    ? withPackage
      ? [8, 8, 64, 24, POLICIES_COL_MAX, 40, 48, 28]
      : [8, 8, 64, 24, POLICIES_COL_MAX, 40, 48]
    : withPackage
      ? [...BASE_COL_MAX, 28]
      : [...BASE_COL_MAX];
  return headers.map((h, i) => {
    let w = h.length;
    for (const row of rows) {
      w = Math.max(w, row[i]?.length ?? 0);
    }
    return Math.min(colMax[i] ?? 48, w);
  });
}

function includePackageCol(includePackage?: boolean): boolean {
  return includePackage !== false;
}

const SEVERITY_COL = 1;

function padRow(
  cells: string[],
  widths: number[],
  decorate?: (col: number, plain: string) => string,
): string {
  return cells
    .map((c, i) => {
      const plain = clip(c, widths[i]!);
      const visible = decorate ? decorate(i, plain) : plain;
      return visible + " ".repeat(Math.max(0, widths[i]! - plain.length));
    })
    .join("  ");
}

export interface FindingsTableFormatResult {
  text: string;
  shown: number;
  omitted: number;
  total: number;
}

const VERIFY_HEADERS = [
  "Priority",
  "Severity",
  "Status",
  "Location",
  "Algorithm",
  "Baseline",
] as const;
const VERIFY_COL_MAX = [8, 8, 18, 64, 24, 8];
const VERIFY_SEVERITY_COL = 1;
const VERIFY_BASELINE_COL = 5;

function colorBaselineMark(inBaseline: boolean): string {
  const mark = inBaseline ? "✓" : "✗";
  if (!COLOR) return mark;
  return inBaseline
    ? `${COLOR.green}${mark}${COLOR.reset}`
    : `${COLOR.red}${mark}${COLOR.reset}`;
}

export function formatVerifyFindingsTable(
  findings: CbomFinding[],
  annotations: readonly FindingBaselineAnnotation[],
  opts: {
    scanRoot: string;
    indent?: string;
    maxRows?: number;
  },
): FindingsTableFormatResult {
  if (findings.length !== annotations.length) {
    throw new Error("annotations length must match findings length");
  }
  const indent = opts.indent ?? "  ";
  const maxRows = opts.maxRows ?? Number.POSITIVE_INFINITY;
  if (findings.length === 0) {
    return { text: `${indent}(no findings)`, shown: 0, omitted: 0, total: 0 };
  }

  const pairs = findings.map((f, i) => ({ f, ann: annotations[i]! }));
  const sorted = pairs.slice().sort((a, b) => {
    const pd = PRI_RANK[a.f.priority] - PRI_RANK[b.f.priority];
    if (pd !== 0) return pd;
    const sd = (SEV_RANK[a.f.severity] ?? 9) - (SEV_RANK[b.f.severity] ?? 9);
    if (sd !== 0) return sd;
    const pa = a.f.location.path;
    const pb = b.f.location.path;
    if (pa !== pb) return pa.localeCompare(pb);
    return (a.f.location.line ?? 0) - (b.f.location.line ?? 0);
  });
  const capped =
    Number.isFinite(maxRows) && maxRows > 0 ? sorted.slice(0, Math.floor(maxRows)) : sorted;
  const omitted = sorted.length - capped.length;
  const headers = [...VERIFY_HEADERS];
  const data = capped.map(({ f, ann }) => [
    f.priority,
    f.severity,
    ann.disposition ?? f.status,
    locationCell(f, opts.scanRoot),
    f.algorithm ?? "",
    ann.in_baseline ? "✓" : "✗",
  ]);
  const widths = headers.map((h, i) => {
    let w = h.length;
    for (const row of data) {
      w = Math.max(w, row[i]?.length ?? 0);
    }
    return Math.min(VERIFY_COL_MAX[i] ?? 48, w);
  });
  const header = indent + padRow(headers, widths);
  const rule = indent + widths.map((w) => "─".repeat(w)).join("──");
  const body = data.map((row, rowIdx) => {
    const inBaseline = capped[rowIdx]!.ann.in_baseline;
    return (
      indent +
      padRow(row, widths, (col, plain) => {
        if (col === VERIFY_SEVERITY_COL) return colorSeverity(plain);
        if (col === VERIFY_BASELINE_COL) return colorBaselineMark(inBaseline);
        return plain;
      })
    );
  });
  const lines = [header, rule, ...body];
  if (omitted > 0) {
    lines.push(`${indent}… +${omitted} more finding${omitted === 1 ? "" : "s"}`);
  }
  return { text: lines.join("\n"), shown: capped.length, omitted, total: sorted.length };
}

export function formatFindingsTable(
  findings: CbomFinding[],
  opts: {
    scanRoot: string;
    indent?: string;
    maxRows?: number;
    /** Default true; set false for live TLS URL scan tables. */
    includePackageColumn?: boolean;
  },
): FindingsTableFormatResult {
  const indent = opts.indent ?? "  ";
  const maxRows = opts.maxRows ?? Number.POSITIVE_INFINITY;
  if (findings.length === 0) {
    return { text: `${indent}(no findings)`, shown: 0, omitted: 0, total: 0 };
  }

  const sorted = sortFindings(findings);
  const capped =
    Number.isFinite(maxRows) && maxRows > 0 ? sorted.slice(0, Math.floor(maxRows)) : sorted;
  const omitted = sorted.length - capped.length;
  const withPackage = includePackageCol(opts.includePackageColumn);
  const withPolicies = capped.some((f) => (f.policies?.length ?? 0) > 0);
  const headers = tableHeaders(withPackage, withPolicies);
  const data = capped.map((f) => rowCells(f, opts.scanRoot, withPackage, withPolicies));
  const widths = columnWidths(headers, data);
  const header = indent + padRow([...headers], widths);
  const rule = indent + widths.map((w) => "─".repeat(w)).join("──");
  const body = data.map(
    (row) => indent + padRow(row, widths, (col, plain) => (col === SEVERITY_COL ? colorSeverity(plain) : plain)),
  );
  const lines = [header, rule, ...body];
  if (omitted > 0) {
    lines.push(`${indent}… +${omitted} more finding${omitted === 1 ? "" : "s"}`);
  }
  return { text: lines.join("\n"), shown: capped.length, omitted, total: sorted.length };
}