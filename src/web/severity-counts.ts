import type { DatabaseSync } from "node:sqlite";

export function severityCountsByReportIds(
  db: DatabaseSync,
  reportIds: string[],
): Map<string, Record<string, number>> {
  const out = new Map<string, Record<string, number>>();
  if (reportIds.length === 0) return out;
  const placeholders = reportIds.map(() => "?").join(",");
  const rows = db
    .prepare(
      `SELECT report_id, severity, COUNT(*) AS c
       FROM ypqc_cbom_findings
       WHERE report_id IN (${placeholders})
       GROUP BY report_id, severity`,
    )
    .all(...reportIds) as { report_id: string; severity: string; c: number }[];
  for (const row of rows) {
    const bucket = { ...(out.get(row.report_id) ?? {}) };
    const key = row.severity === "none" ? "info" : row.severity;
    bucket[key] = (bucket[key] ?? 0) + row.c;
    out.set(row.report_id, bucket);
  }
  return out;
}