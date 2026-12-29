export function deleteReportFinding(
  db: import("node:sqlite").DatabaseSync,
  reportId: string,
  findingId: string,
): boolean {
  const result = db
    .prepare(
      `DELETE FROM ypqc_cbom_findings WHERE report_id = ? AND finding_id = ?`,
    )
    .run(reportId, findingId);
  if (result.changes === 0) return false;
  db.prepare(
    `UPDATE ypqc_cbom_reports
     SET findings_count = (SELECT COUNT(*) FROM ypqc_cbom_findings WHERE report_id = ?)
     WHERE id = ?`,
  ).run(reportId, reportId);
  return true;
}