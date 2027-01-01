import type { DatabaseSync } from "node:sqlite";
import { parseScanReportJson } from "../baseline.js";
import {
  defaultScanDisplayName,
  parseScanTargetJson,
  scanTargetJson,
  scanTargetsSame,
  type ScanTarget,
} from "../scan-target.js";
import type { CbomFinding, ScanResult } from "../types.js";
import { sha384Hex, randomId } from "./crypto-util.js";
import { listPolicyPackIds } from "../policy/load.js";
import { requireProjectId } from "./projects.js";

export const YPQC_MAX_FINDINGS_PER_UPLOAD = 10_000;
import {
  latestReportIdForMatchingTarget,
  seriesRootDisplayName,
  seriesRootPolicyPack,
} from "./scan-series.js";

export type ImportSource = "ui" | "api";

export type ImportScanOptions = {
  displayName?: string;
  projectId?: string | null;
  /** Next version in the same scan series — id of any scan row in that series. */
  newVersionOfScan?: string;
};

export type ImportScanResult = {
  reportId: string;
  duplicate: boolean;
  projectId: string;
  scanSeriesId: string;
  scanVersion: number;
  /** When a new v1 scan matches an existing target; use Import new version on that scan. */
  sameTargetLatestReportId?: string;
};

export type ImportVerifyStepStatus = "pass" | "warn" | "fail";

export type ImportVerifyStep = {
  id: string;
  label: string;
  status: ImportVerifyStepStatus;
  message: string;
};

export type ImportVerifyResult = {
  steps: ImportVerifyStep[];
  canImport: boolean;
  importType?: "new_scan" | "new_version";
  nextScanVersion?: number;
  /** Identical content already in this project — open scan instead of re-import. */
  duplicateReportId?: string;
};

function appendVerifyOutcome(
  steps: ImportVerifyStep[],
  opts?: { duplicateWarning?: boolean },
): void {
  const fail = steps.find((s) => s.status === "fail");
  if (fail) {
    steps.push({
      id: "outcome",
      label: "Invalid",
      status: "fail",
      message: fail.message,
    });
    return;
  }
  if (opts?.duplicateWarning) {
    steps.push({
      id: "outcome",
      label: "Warning",
      status: "warn",
      message: "This CBOM is already in the project. Open the existing scan instead.",
    });
    return;
  }
  steps.push({
    id: "outcome",
    label: "Valid",
    status: "pass",
    message: "Ready to import",
  });
}

export function verifyImportScanResultJson(
  db: DatabaseSync,
  raw: string,
  options: ImportScanOptions = {},
): ImportVerifyResult {
  const steps: ImportVerifyStep[] = [];
  const importType = options.newVersionOfScan?.trim() ? "new_version" : "new_scan";
  const finish = (extra?: Partial<ImportVerifyResult>): ImportVerifyResult => {
    const canImport = !steps.some((s) => s.status === "fail") && !extra?.duplicateReportId;
    return {
      steps,
      canImport,
      importType,
      ...extra,
    };
  };
  const fail = (step: ImportVerifyStep) => {
    steps.push(step);
    appendVerifyOutcome(steps);
    return finish({ canImport: false });
  };

  let report: ScanResult;
  try {
    report = parseScanReportJson(JSON.parse(raw));
    steps.push({
      id: "type",
      label: "Type",
      status: "pass",
      message: importType === "new_version" ? "New version" : "New scan",
    });
    steps.push({
      id: "format",
      label: "Format",
      status: "pass",
      message: `Schema v${report.schema_version} · ${report.findings.length} findings`,
    });
  } catch (err) {
    return fail({
      id: "format",
      label: "Format",
      status: "fail",
      message: err instanceof Error ? err.message : String(err),
    });
  }

  if (report.findings.length > YPQC_MAX_FINDINGS_PER_UPLOAD) {
    return fail({
      id: "format",
      label: "Format",
      status: "fail",
      message: `Too many findings (max ${YPQC_MAX_FINDINGS_PER_UPLOAD})`,
    });
  }

  const policySlug = report.policy_pack.trim();
  const registeredPacks = new Set(listPolicyPackIds());
  if (!policySlug) {
    return fail({
      id: "policy",
      label: "Policy",
      status: "fail",
      message: "Scan is missing policy_pack",
    });
  }
  if (!registeredPacks.has(policySlug)) {
    return fail({
      id: "policy",
      label: "Policy",
      status: "fail",
      message: `Policy pack "${policySlug}" is not registered`,
    });
  }

  let projectId: string;
  try {
    projectId = requireProjectId(db, options.projectId);
  } catch (err) {
    return fail({
      id: "import",
      label: "Import",
      status: "fail",
      message: err instanceof Error ? err.message : String(err),
    });
  }

  const fp = contentFingerprint(report);
  const existingDuplicate = db
    .prepare(
      "SELECT id, scan_version FROM ypqc_cbom_reports WHERE project_id = ? AND content_sha384 = ? LIMIT 1",
    )
    .get(projectId, fp) as { id: string; scan_version: number } | undefined;
  if (existingDuplicate) {
    const ver =
      existingDuplicate.scan_version > 1 ? `v${existingDuplicate.scan_version}` : "v1";
    steps.push({
      id: "scan",
      label: "Scan",
      status: "warn",
      message: `This CBOM scan is already in the project as ${ver}`,
    });
    appendVerifyOutcome(steps, { duplicateWarning: true });
    return finish({ canImport: false, duplicateReportId: existingDuplicate.id });
  }

  const isNewVersion = Boolean(options.newVersionOfScan?.trim());
  let nextScanVersion: number | undefined;

  if (isNewVersion) {
    const parentId = options.newVersionOfScan!.trim();
    const parent = db
      .prepare(
        `SELECT scan_series_id FROM ypqc_cbom_reports
         WHERE id = ? AND project_id = ? LIMIT 1`,
      )
      .get(parentId, projectId) as { scan_series_id: string } | undefined;
    if (!parent?.scan_series_id) {
      return fail({
        id: "series",
        label: "Scan series",
        status: "fail",
        message: "Root scan not found in this project",
      });
    }

    const resolved = resolveScanSeries(db, projectId, parentId);
    nextScanVersion = resolved.scanVersion;
    steps.push({
      id: "series",
      label: "Version slot",
      status: "pass",
      message: `Import will create v${resolved.scanVersion} in this series`,
    });

    try {
      assertNewVersionMatchesSeriesSource(db, resolved.scanSeriesId, report.target);
      const t = report.target;
      const targetLabel =
        t.url?.trim() || t.path?.trim() || "—";
      steps.push({
        id: "target",
        label: "Scan target",
        status: "pass",
        message: `Matches series root (${targetLabel})`,
      });
    } catch (err) {
      return fail({
        id: "target",
        label: "Scan target",
        status: "fail",
        message: err instanceof Error ? err.message : String(err),
      });
    }

    try {
      assertNewVersionScannedAfterPrevious(
        db,
        resolved.scanSeriesId,
        report.scanned_at,
      );
      steps.push({
        id: "scanned_at",
        label: "Scanned time",
        status: "pass",
        message: `After latest version (${report.scanned_at})`,
      });
    } catch (err) {
      return fail({
        id: "scanned_at",
        label: "Scanned time",
        status: "fail",
        message: err instanceof Error ? err.message : String(err),
      });
    }

    const rootPolicy = seriesRootPolicyPack(db, resolved.scanSeriesId);
    if (rootPolicy && report.policy_pack.trim() !== rootPolicy) {
      return fail({
        id: "policy",
        label: "Policy",
        status: "fail",
        message: `Policy must match series (${rootPolicy}); file uses ${report.policy_pack}`,
      });
    }
    steps.push({
      id: "policy",
      label: "Policy",
      status: "pass",
      message: rootPolicy ?? policySlug,
    });
    steps.push({
      id: "scan",
      label: "Scan",
      status: "pass",
      message: `New version · will import as v${nextScanVersion}`,
    });
  } else {
    steps.push({
      id: "policy",
      label: "Policy",
      status: "pass",
      message: policySlug,
    });
    const sameTargetId = latestReportIdForMatchingTarget(db, projectId, report.target);
    if (sameTargetId) {
      steps.push({
        id: "asset",
        label: "Asset",
        status: "warn",
        message: "Another scan series uses this path/URL — prefer Import new version on that scan",
      });
    } else {
      steps.push({
        id: "asset",
        label: "Asset",
        status: "pass",
        message: "New asset for this project",
      });
    }
    steps.push({
      id: "scan",
      label: "Scan",
      status: "pass",
      message: "Not already in this project",
    });
  }

  appendVerifyOutcome(steps);
  return finish(nextScanVersion != null ? { nextScanVersion } : {});
}

function contentFingerprint(report: ScanResult): string {
  const payload = JSON.stringify({
    target: report.target,
    policy_pack: report.policy_pack,
    scanned_at: report.scanned_at,
    findings: report.findings.map((f) => f.fingerprint).sort(),
  });
  return sha384Hex(payload);
}

function resolveScanSeries(
  db: DatabaseSync,
  projectId: string,
  newVersionOfScan: string | undefined,
): { scanSeriesId: string; scanVersion: number } {
  if (!newVersionOfScan?.trim()) {
    return { scanSeriesId: randomId(), scanVersion: 1 };
  }
  const parent = db
    .prepare(
      `SELECT scan_series_id FROM ypqc_cbom_reports
       WHERE id = ? AND project_id = ? LIMIT 1`,
    )
    .get(newVersionOfScan.trim(), projectId) as { scan_series_id: string } | undefined;
  if (!parent?.scan_series_id) {
    throw new Error("Parent scan not found in this project");
  }
  const maxRow = db
    .prepare(
      `SELECT MAX(scan_version) AS m FROM ypqc_cbom_reports WHERE scan_series_id = ?`,
    )
    .get(parent.scan_series_id) as { m: number | null };
  const next = (maxRow.m ?? 0) + 1;
  return { scanSeriesId: parent.scan_series_id, scanVersion: next };
}

function assertNewVersionMatchesSeriesSource(
  db: DatabaseSync,
  scanSeriesId: string,
  incoming: ScanTarget,
): void {
  const row = db
    .prepare(
      `SELECT scan_target_json FROM ypqc_cbom_reports
       WHERE scan_series_id = ?
       ORDER BY scan_version ASC
       LIMIT 1`,
    )
    .get(scanSeriesId) as { scan_target_json: string } | undefined;
  if (!row) {
    throw new Error("Scan series not found");
  }
  const anchor = parseScanTargetJson(row.scan_target_json);
  if (!scanTargetsSame(anchor, incoming)) {
    throw new Error(
      "New version must use the same scan target (path or URL) as the first import in this series",
    );
  }
}

function parseScannedAtMs(scannedAt: string, label: string): number {
  const ms = Date.parse(scannedAt);
  if (!Number.isFinite(ms)) {
    throw new Error(`Invalid ${label} scanned_at timestamp`);
  }
  return ms;
}

/** New version must be chronologically after the latest row in the series. */
function assertNewVersionScannedAfterPrevious(
  db: DatabaseSync,
  scanSeriesId: string,
  incomingScannedAt: string,
): void {
  const row = db
    .prepare(
      `SELECT scanned_at FROM ypqc_cbom_reports
       WHERE scan_series_id = ?
       ORDER BY scan_version DESC
       LIMIT 1`,
    )
    .get(scanSeriesId) as { scanned_at: string } | undefined;
  if (!row) {
    throw new Error("Scan series not found");
  }
  const prevMs = parseScannedAtMs(row.scanned_at, "previous");
  const nextMs = parseScannedAtMs(incomingScannedAt, "incoming");
  if (nextMs <= prevMs) {
    throw new Error(
      "New version scanned time must be after the previous version in this series",
    );
  }
}

export function importScanResultJson(
  db: DatabaseSync,
  raw: string,
  source: ImportSource,
  options: ImportScanOptions = {},
): ImportScanResult {
  const report = parseScanReportJson(JSON.parse(raw));
  const projectId = requireProjectId(db, options.projectId);
  const fp = contentFingerprint(report);
  const isNewVersion = Boolean(options.newVersionOfScan?.trim());

  if (!isNewVersion) {
    const existing = db
      .prepare(
        "SELECT id, scan_series_id, scan_version FROM ypqc_cbom_reports WHERE project_id = ? AND content_sha384 = ? LIMIT 1",
      )
      .get(projectId, fp) as
      | { id: string; scan_series_id: string; scan_version: number }
      | undefined;
    if (existing) {
      return {
        reportId: existing.id,
        duplicate: true,
        projectId,
        scanSeriesId: existing.scan_series_id,
        scanVersion: existing.scan_version,
        sameTargetLatestReportId: existing.id,
      };
    }
  }

  const { scanSeriesId, scanVersion } = resolveScanSeries(
    db,
    projectId,
    options.newVersionOfScan,
  );

  if (isNewVersion) {
    assertNewVersionMatchesSeriesSource(db, scanSeriesId, report.target);
    assertNewVersionScannedAfterPrevious(db, scanSeriesId, report.scanned_at);
  }

  const displayName =
    options.displayName?.trim() ||
    (isNewVersion ? seriesRootDisplayName(db, scanSeriesId) : null) ||
    defaultScanDisplayName(report.target);

  const reportId = randomId();
  const insertReport = db.prepare(`
    INSERT INTO ypqc_cbom_reports (
      id, project_id, scan_series_id, scan_version, display_name, schema_version, scanned_at, duration_ms,
      scan_target_json, policy_pack, tool_name, tool_version, summary_json, findings_count,
      content_sha384, raw_report_json, import_source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertFinding = db.prepare(`
    INSERT INTO ypqc_cbom_findings (
      id, report_id, finding_id, fingerprint, source, rule_id, algorithm, role,
      location_json, post_quantum_impact, nist_status, policy_violations_json,
      recommended_json, priority, severity, notes, status, pqc_label, compliance_posture, detail_json
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec("BEGIN");
  try {
    insertReport.run(
      reportId,
      projectId,
      scanSeriesId,
      scanVersion,
      displayName,
      report.schema_version,
      report.scanned_at,
      report.duration_ms,
      scanTargetJson(report.target),
      report.policy_pack,
      report.tool.name,
      report.tool.version,
      JSON.stringify(report.summary),
      report.findings.length,
      fp,
      raw,
      source,
    );
    for (const f of report.findings) {
      insertFinding.run(...findingRow(reportId, f));
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
  const sameTargetLatestReportId =
    !isNewVersion && scanVersion === 1
      ? (latestReportIdForMatchingTarget(db, projectId, report.target, reportId) ?? undefined)
      : undefined;

  return {
    reportId,
    duplicate: false,
    projectId,
    scanSeriesId,
    scanVersion,
    ...(sameTargetLatestReportId ? { sameTargetLatestReportId } : {}),
  };
}

function findingRow(reportId: string, f: CbomFinding): (string | number | null)[] {
  const detail: Record<string, unknown> = {};
  if (f.key_profile) detail.key_profile = f.key_profile;
  if (f.playbook) detail.playbook = f.playbook;
  if (f.source_scope) detail.source_scope = f.source_scope;
  if (f.compliance_tier) detail.compliance_tier = f.compliance_tier;
  return [
    randomId(),
    reportId,
    f.id,
    f.fingerprint,
    f.source,
    f.rule_id,
    f.algorithm ?? null,
    f.role ?? null,
    JSON.stringify(f.location),
    f.post_quantum_impact,
    f.nist_status,
    JSON.stringify(f.policy_violations ?? []),
    JSON.stringify(f.recommended ?? []),
    f.priority,
    f.severity,
    f.notes ?? null,
    f.status ?? "open",
    f.pqc_label ?? null,
    f.compliance_posture ?? null,
    Object.keys(detail).length ? JSON.stringify(detail) : null,
  ];
}