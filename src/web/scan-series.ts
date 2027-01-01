import type { DatabaseSync } from "node:sqlite";
import {
  parseScanTargetJson,
  scanTargetsSame,
  type ScanTarget,
} from "../scan-target.js";

export type SeriesVersionRow = {
  id: string;
  scan_version: number;
  scanned_at: string;
  policy_pack: string;
  display_name: string | null;
};

export function listSeriesVersions(
  db: DatabaseSync,
  scanSeriesId: string,
): SeriesVersionRow[] {
  return db
    .prepare(
      `SELECT id, scan_version, scanned_at, policy_pack, display_name FROM ypqc_cbom_reports
       WHERE scan_series_id = ?
       ORDER BY scan_version ASC`,
    )
    .all(scanSeriesId) as SeriesVersionRow[];
}

export function updateReportDisplayName(
  db: DatabaseSync,
  reportId: string,
  displayName: string,
): { id: string; display_name: string } | null {
  const name = displayName.trim();
  if (!name) return null;
  const row = db.prepare(`SELECT id FROM ypqc_cbom_reports WHERE id = ?`).get(reportId) as
    | { id: string }
    | undefined;
  if (!row) return null;
  db.prepare(`UPDATE ypqc_cbom_reports SET display_name = ? WHERE id = ?`).run(name, reportId);
  return { id: reportId, display_name: name };
}

/** Latest report id in project whose scan target matches (any series). */
export type ProjectScanSeriesHead = {
  id: string;
  project_id: string;
  scan_series_id: string;
  scan_version: number;
  version_count: number;
  display_name: string;
  /** v1 report id — use as import parent; server assigns next scan_version. */
  series_root_report_id: string;
  scanned_at: string;
  policy_pack: string;
  series_root_policy_pack: string;
  findings_count: number;
  import_source: string;
  created_at: string;
  summary_json: unknown;
};

/** One row per scan series: latest version metrics + v1 display name. */
export function listProjectScanSeriesHeads(
  db: DatabaseSync,
  projectId: string,
): ProjectScanSeriesHead[] {
  return db
    .prepare(
      `SELECT
          head.id,
          head.project_id,
          head.scan_series_id,
          head.scan_version,
          head.scanned_at,
          head.policy_pack,
          head.findings_count,
          head.import_source,
          head.created_at,
          head.summary_json,
          (SELECT COUNT(*) FROM ypqc_cbom_reports c
           WHERE c.scan_series_id = head.scan_series_id) AS version_count,
          (SELECT r0.id FROM ypqc_cbom_reports r0
           WHERE r0.scan_series_id = head.scan_series_id
           ORDER BY r0.scan_version ASC
           LIMIT 1) AS series_root_report_id,
          (SELECT r0.display_name FROM ypqc_cbom_reports r0
           WHERE r0.scan_series_id = head.scan_series_id
           ORDER BY r0.scan_version ASC
           LIMIT 1) AS display_name,
          (SELECT r0.policy_pack FROM ypqc_cbom_reports r0
           WHERE r0.scan_series_id = head.scan_series_id
           ORDER BY r0.scan_version ASC
           LIMIT 1) AS series_root_policy_pack
       FROM ypqc_cbom_reports head
       INNER JOIN (
         SELECT scan_series_id, MAX(scan_version) AS max_ver
         FROM ypqc_cbom_reports
         WHERE project_id = ?
         GROUP BY scan_series_id
       ) latest ON latest.scan_series_id = head.scan_series_id
         AND head.scan_version = latest.max_ver
       WHERE head.project_id = ?
       ORDER BY head.created_at DESC
       LIMIT 200`,
    )
    .all(projectId, projectId) as ProjectScanSeriesHead[];
}

export function seriesRootPolicyPack(
  db: DatabaseSync,
  scanSeriesId: string,
): string | null {
  const row = db
    .prepare(
      `SELECT policy_pack FROM ypqc_cbom_reports
       WHERE scan_series_id = ?
       ORDER BY scan_version ASC
       LIMIT 1`,
    )
    .get(scanSeriesId) as { policy_pack: string | null } | undefined;
  const pack = row?.policy_pack?.trim();
  return pack || null;
}

export function seriesRootDisplayName(
  db: DatabaseSync,
  scanSeriesId: string,
): string | null {
  const row = db
    .prepare(
      `SELECT display_name FROM ypqc_cbom_reports
       WHERE scan_series_id = ?
       ORDER BY scan_version ASC
       LIMIT 1`,
    )
    .get(scanSeriesId) as { display_name: string | null } | undefined;
  const name = row?.display_name?.trim();
  return name || null;
}

export function deleteScanSeries(
  db: DatabaseSync,
  projectId: string,
  scanSeriesId: string,
): number {
  const result = db
    .prepare(
      `DELETE FROM ypqc_cbom_reports WHERE project_id = ? AND scan_series_id = ?`,
    )
    .run(projectId, scanSeriesId);
  return Number(result.changes);
}

export type DeleteSingleVersionResult = {
  deletedReports: number;
  seriesRemoved: boolean;
  navigateToReportId: string | null;
};

/** Remove one report row; sole version removes the whole series. Cannot remove v1 while v2+ exist. */
export function deleteSingleReportVersion(
  db: DatabaseSync,
  reportId: string,
): DeleteSingleVersionResult {
  const row = db
    .prepare(
      `SELECT id, project_id, scan_series_id, scan_version
       FROM ypqc_cbom_reports WHERE id = ? LIMIT 1`,
    )
    .get(reportId.trim()) as
    | {
        id: string;
        project_id: string;
        scan_series_id: string;
        scan_version: number;
      }
    | undefined;
  if (!row?.project_id) {
    return { deletedReports: 0, seriesRemoved: false, navigateToReportId: null };
  }
  const seriesId = row.scan_series_id?.trim() || row.id;
  const countRow = db
    .prepare(
      `SELECT COUNT(*) AS c FROM ypqc_cbom_reports WHERE scan_series_id = ?`,
    )
    .get(seriesId) as { c: number };

  if (countRow.c <= 1) {
    const n = deleteScanSeries(db, row.project_id, seriesId);
    return {
      deletedReports: n,
      seriesRemoved: n > 0,
      navigateToReportId: null,
    };
  }

  if (row.scan_version === 1) {
    throw new Error(
      "Cannot delete the root version while newer versions exist. Delete later versions first.",
    );
  }

  db.prepare("DELETE FROM ypqc_cbom_reports WHERE id = ?").run(row.id);
  const fallback = db
    .prepare(
      `SELECT id FROM ypqc_cbom_reports
       WHERE scan_series_id = ?
       ORDER BY scan_version DESC
       LIMIT 1`,
    )
    .get(seriesId) as { id: string } | undefined;

  return {
    deletedReports: 1,
    seriesRemoved: false,
    navigateToReportId: fallback?.id ?? null,
  };
}

/** Delete all versions; resolves series from any report id in the project. */
export function deleteScanSeriesByReportId(
  db: DatabaseSync,
  reportId: string,
): number {
  const row = db
    .prepare(
      `SELECT project_id, scan_series_id FROM ypqc_cbom_reports WHERE id = ? LIMIT 1`,
    )
    .get(reportId.trim()) as
    | { project_id: string; scan_series_id: string | null }
    | undefined;
  if (!row?.project_id) return 0;
  const seriesId = row.scan_series_id?.trim() || reportId.trim();
  return deleteScanSeries(db, row.project_id, seriesId);
}

export function latestReportIdForMatchingTarget(
  db: DatabaseSync,
  projectId: string,
  target: ScanTarget,
  excludeReportId?: string,
): string | null {
  const rows = db
    .prepare(
      `SELECT id, scan_series_id, scan_target_json, scan_version
       FROM ypqc_cbom_reports
       WHERE project_id = ?
       ORDER BY scan_version ASC, created_at ASC`,
    )
    .all(projectId) as {
      id: string;
      scan_series_id: string;
      scan_target_json: string;
      scan_version: number;
    }[];

  let best: { id: string; scan_version: number } | null = null;
  for (const row of rows) {
    if (excludeReportId && row.id === excludeReportId) continue;
    const stored = parseScanTargetJson(row.scan_target_json);
    if (!scanTargetsSame(stored, target)) continue;
    if (!best || row.scan_version > best.scan_version) {
      best = { id: row.id, scan_version: row.scan_version };
    }
  }
  return best?.id ?? null;
}