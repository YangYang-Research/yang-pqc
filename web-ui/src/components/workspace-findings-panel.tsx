import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { FindingStatusSelect } from "@/components/finding-status-select";
import { FindingToneBadge } from "@/components/finding-tone-badge";
import { PqcLabelBadge } from "@/components/pqc-label-badge";
import { PaginatedTableFooter } from "@/components/paginated-table-footer";
import { TableListToolbar } from "@/components/table-list-toolbar";
import { api, type ProjectRow } from "@/lib/api";
import type { WorkspaceFindingRow } from "@/lib/dashboard-stats";
import { locationLabelFromJson } from "@/lib/finding-display";
import { normalizeFindingStatus, type FindingWorkflowStatusValue } from "@/lib/finding-status";
import { normalizePqcLabelFromFinding } from "@/lib/pqc-label";
import { displayPriorityForFinding } from "@/lib/priority";
import { projectDetailPath, scanDetailPath } from "@/lib/project-paths";
import { scanVersionLabel } from "@/lib/scan-version";
import { displaySeverity } from "@/lib/severity";
import { canWriteWorkspace } from "@/lib/workspace-role";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function WorkspaceFindingsPanel({
  projects,
  role,
}: {
  projects: ProjectRow[];
  role: Parameters<typeof canWriteWorkspace>[0];
}) {
  const [rows, setRows] = useState<WorkspaceFindingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 25;
  const readOnly = !canWriteWorkspace(role);

  const refresh = useCallback(async () => {
    const data = await api<{ findings: WorkspaceFindingRow[] }>("/api/findings");
    setRows(data.findings);
  }, []);

  useEffect(() => {
    setLoading(true);
    refresh()
      .catch((e) => toast.error(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, [refresh, projects.length]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((f) => {
      const loc = locationLabelFromJson(f.location_json).toLowerCase();
      return (
        f.project_name.toLowerCase().includes(q) ||
        (f.report_display_name ?? "").toLowerCase().includes(q) ||
        f.rule_id.toLowerCase().includes(q) ||
        f.finding_id.toLowerCase().includes(q) ||
        loc.includes(q) ||
        (f.algorithm ?? "").toLowerCase().includes(q)
      );
    });
  }, [rows, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const onStatusChange = async (row: WorkspaceFindingRow, status: FindingWorkflowStatusValue) => {
    if (readOnly) return;
    try {
      await api(`/api/reports/${row.report_id}/findings/${row.finding_id}`, {
        method: "PATCH",
        body: JSON.stringify({ status }),
      });
      setRows((prev) =>
        prev.map((r) =>
          r.finding_id === row.finding_id && r.report_id === row.report_id
            ? { ...r, status }
            : r,
        ),
      );
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-4 overflow-auto">
      <div className="space-y-1">
        <h1 className="text-lg font-semibold tracking-tight">Findings</h1>
        <p className="text-sm text-muted-foreground">
          Deduped findings from the latest scan version per series (one row per fingerprint per
          project).
        </p>
      </div>
        {!loading && rows.length > 0 ? (
          <TableListToolbar
            query={query}
            onQueryChange={setQuery}
            searchPlaceholder="Project, scan, rule, location…"
            searchAriaLabel="Search workspace findings"
          />
        ) : null}
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Project</TableHead>
                <TableHead>Scan</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead>PQC</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={7}>
                    <Skeleton className="h-12 w-full" />
                  </TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={7} className="text-muted-foreground">
                    {rows.length === 0 ? "No findings yet." : "No matches."}
                  </TableCell>
                </TableRow>
              ) : (
                pageItems.map((f) => (
                  <TableRow key={`${f.report_id}:${f.finding_id}`}>
                    <TableCell className="text-sm">
                      <Link className="hover:underline" to={projectDetailPath(f.project_id)}>
                        {f.project_name}
                      </Link>
                    </TableCell>
                    <TableCell className="max-w-[12rem] truncate text-sm">
                      <Link
                        className="hover:underline"
                        to={scanDetailPath(f.project_id, f.report_id)}
                        title={f.report_display_name ?? f.report_id}
                      >
                        {f.report_display_name?.trim() || f.report_id.slice(0, 8)}{" "}
                        <span className="text-muted-foreground">
                          {scanVersionLabel(f.scan_version)}
                        </span>
                      </Link>
                    </TableCell>
                    <TableCell>
                      <FindingToneBadge kind="priority" value={displayPriorityForFinding(f)} />
                    </TableCell>
                    <TableCell>
                      <FindingToneBadge
                        kind="severity"
                        value={displaySeverity(f.severity, f.priority)}
                      />
                    </TableCell>
                    <TableCell>
                      <PqcLabelBadge
                        value={normalizePqcLabelFromFinding({
                          pqc_label: f.pqc_label,
                          rule_id: f.rule_id,
                          priority: f.priority,
                        })}
                      />
                    </TableCell>
                    <TableCell className="max-w-[14rem] truncate font-mono text-xs">
                      {locationLabelFromJson(f.location_json)}
                    </TableCell>
                    <TableCell>
                      <FindingStatusSelect
                        value={normalizeFindingStatus(f.status)}
                        disabled={readOnly}
                        onValueChange={(status) => void onStatusChange(f, status)}
                      />
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>
        {!loading && filtered.length > 0 ? (
          <PaginatedTableFooter
            rangeStart={filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1}
            rangeEnd={Math.min(safePage * pageSize, filtered.length)}
            total={filtered.length}
            page={safePage}
            pageCount={pageCount}
            onPageChange={setPage}
          />
        ) : null}
    </div>
  );
}