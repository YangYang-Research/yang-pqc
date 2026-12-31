import type { DatabaseSync } from "node:sqlite";
import { findingsEligibleForBaseline, slotsFromFindings } from "../baseline.js";
import type {
  CbomFinding,
  InventoryBaselineFile,
  ScanLocation,
} from "../types.js";
import { isFindingWorkflowStatus } from "./finding-status.js";

type FindingRow = {
  fingerprint: string;
  location_json: string;
  status: string;
  detail_json: string | null;
};

function parseLocation(raw: string): ScanLocation {
  const v = JSON.parse(raw) as ScanLocation;
  if (typeof v.path !== "string") {
    throw new Error("finding location missing path");
  }
  return v;
}

function statusExpiresFromDetail(
  status: string,
  detailJson: string | null,
): string | undefined {
  if (status !== "accepted_risk" || !detailJson?.trim()) return undefined;
  try {
    const detail = JSON.parse(detailJson) as {
      workflow?: { accepted_risk_expires_at?: string };
    };
    const day = detail.workflow?.accepted_risk_expires_at?.trim();
    if (!day) return undefined;
    if (day.includes("T")) return day;
    return `${day}T23:59:59.999Z`;
  } catch {
    return undefined;
  }
}

function rowToFinding(row: FindingRow): CbomFinding | null {
  if (!isFindingWorkflowStatus(row.status)) return null;
  const location = parseLocation(row.location_json);
  const status_expires_at = statusExpiresFromDetail(row.status, row.detail_json);
  return {
    id: "studio-export",
    source: "code",
    rule_id: "studio-export",
    location,
    post_quantum_impact: "classical_weak",
    nist_status: "allowed",
    policy_violations: [],
    recommended: [],
    priority: "P5",
    severity: "info",
    fingerprint: row.fingerprint,
    found: "1970-01-01T00:00:00.000Z",
    status: row.status,
    ...(status_expires_at ? { status_expires_at } : {}),
  };
}

export function buildReportBaselineFile(
  db: DatabaseSync,
  reportId: string,
): InventoryBaselineFile {
  const report = db
    .prepare(
      `SELECT policy_pack FROM ypqc_cbom_reports WHERE id = ? LIMIT 1`,
    )
    .get(reportId.trim()) as { policy_pack: string } | undefined;
  if (!report) {
    throw new Error("Report not found");
  }

  const rows = db
    .prepare(
      `SELECT fingerprint, location_json, status, detail_json
       FROM ypqc_cbom_findings WHERE report_id = ?`,
    )
    .all(reportId.trim()) as FindingRow[];

  const findings: CbomFinding[] = [];
  for (const row of rows) {
    const f = rowToFinding(row);
    if (f) findings.push(f);
  }
  const eligible = findingsEligibleForBaseline(findings);
  if (eligible.length === 0) {
    throw new Error(
      "No eligible findings in this scan. Mark findings as resolved, accepted risk, false positive, or compliant before exporting a baseline.",
    );
  }
  return {
    version: 1,
    policy: report.policy_pack.trim(),
    slots: slotsFromFindings(eligible),
  };
}

export function baselineDownloadFilename(displayName: string): string {
  const base =
    displayName
      .trim()
      .replace(/[^\w.-]+/g, "_")
      .replace(/_+/g, "_") || "scan";
  return `ypqc-baseline-${base}.json`;
}