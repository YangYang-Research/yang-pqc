import { useCallback, useEffect, useMemo, useState } from "react";
import { FindingDetailPanel } from "@/components/finding-detail-panel";
import {
  WorkspaceFindingsFilterControls,
  filterWorkspaceFindingsByColumns,
  useWorkspaceFindingColumnFilters,
} from "@/components/workspace-findings-filters";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { FindingStatusSelect } from "@/components/finding-status-select";
import { FindingToneBadge } from "@/components/finding-tone-badge";
import { PqcLabelBadge } from "@/components/pqc-label-badge";
import { PaginatedTableFooter, type TablePageSize } from "@/components/paginated-table-footer";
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
import {
  SOURCE_SCOPE_LABEL,
  SOURCE_SCOPE_ORDER,
  type SourceScopeKey,
} from "@/lib/dimension-display";
import type { FindingWorkflowPatch } from "@/lib/finding-workflow";
import {
  workspaceFindingRowKey,
  workspaceFindingToScanFinding,
} from "@/lib/workspace-finding";
import { canWriteWorkspace } from "@/lib/workspace-role";
import { Badge } from "@/components/ui/badge";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "cn";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

function sourceScopeLabel(raw: string | null | undefined): string {
  const key = raw?.trim().toLowerCase();
  if (key && (SOURCE_SCOPE_ORDER as readonly string[]).includes(key)) {
    return SOURCE_SCOPE_LABEL[key as SourceScopeKey];
  }
  return "—";
}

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
  const [pageSize, setPageSize] = useState<TablePageSize>(20);
  const columnFilters = useWorkspaceFindingColumnFilters();
  const [activeRowKey, setActiveRowKey] = useState<string | null>(null);
  const [statusSaving, setStatusSaving] = useState(false);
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
    const byColumns = filterWorkspaceFindingsByColumns(rows, columnFilters.filters);
    const q = query.trim().toLowerCase();
    if (!q) return byColumns;
    return byColumns.filter((f) => {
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
  }, [rows, query, columnFilters.filters]);

  useEffect(() => {
    setPage(1);
  }, [query, columnFilters.filters, pageSize]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const rowByKey = useMemo(() => {
    const map = new Map<string, WorkspaceFindingRow>();
    for (const row of rows) {
      map.set(workspaceFindingRowKey(row), row);
    }
    return map;
  }, [rows]);

  const activeRow = activeRowKey ? (rowByKey.get(activeRowKey) ?? null) : null;
  const activeFinding = activeRow ? workspaceFindingToScanFinding(activeRow) : null;

  useEffect(() => {
    if (activeRowKey && !rowByKey.has(activeRowKey)) {
      setActiveRowKey(null);
    }
  }, [activeRowKey, rowByKey]);

  const applyFindingPatch = useCallback(
    (rowKey: string, res: { status: string; detail_json: string | null }) => {
      setRows((prev) =>
        prev.map((r) =>
          workspaceFindingRowKey(r) === rowKey
            ? { ...r, status: res.status, detail_json: res.detail_json }
            : r,
        ),
      );
    },
    [],
  );

  const patchFinding = useCallback(
    async (row: WorkspaceFindingRow, body: FindingWorkflowPatch | { status: FindingWorkflowStatusValue }) => {
      if (readOnly) return false;
      const rowKey = workspaceFindingRowKey(row);
      setStatusSaving(true);
      try {
        const res = await api<{ status: string; detail_json: string | null }>(
          `/api/reports/${row.report_id}/findings/${row.finding_id}`,
          { method: "PATCH", body: JSON.stringify(body) },
        );
        applyFindingPatch(rowKey, res);
        return true;
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
        return false;
      } finally {
        setStatusSaving(false);
      }
    },
    [applyFindingPatch, readOnly],
  );

  const onStatusChange = async (row: WorkspaceFindingRow, status: FindingWorkflowStatusValue) => {
    await patchFinding(row, { status });
  };

  const onWorkflowChange = async (patch: FindingWorkflowPatch) => {
    if (!activeRow) return;
    const saved = await patchFinding(activeRow, patch);
    if (saved) toast.success("Finding status updated");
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
          <div className="mb-1 flex flex-col gap-3">
            <TableListToolbar
              query={query}
              onQueryChange={setQuery}
              searchPlaceholder="Project, scan, location, alg…"
              searchAriaLabel="Search workspace findings"
              pageSize={pageSize}
              onPageSizeChange={setPageSize}
            />
            <div className="flex flex-wrap items-center gap-3">
              <WorkspaceFindingsFilterControls
                filters={columnFilters.filters}
                onPriorityChange={columnFilters.setPriority}
                onSeverityChange={columnFilters.setSeverity}
                onPqcChange={columnFilters.setPqc}
                onStatusChange={columnFilters.setStatus}
                onSourceScopeChange={columnFilters.setSourceScope}
                onPostQuantumImpactChange={columnFilters.setPostQuantumImpact}
                onReset={columnFilters.reset}
                filtersActive={columnFilters.active}
              />
            </div>
          </div>
        ) : null}
        <div className="overflow-x-auto rounded-md border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Project</TableHead>
                <TableHead>Scan</TableHead>
                <TableHead>Priority</TableHead>
                <TableHead>Severity</TableHead>
                <TableHead>Location</TableHead>
                <TableHead>PQC</TableHead>
                <TableHead>Source scope</TableHead>
                <TableHead>Status</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {loading ? (
                <TableRow>
                  <TableCell colSpan={8}>
                    <Skeleton className="h-12 w-full" />
                  </TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={8} className="text-muted-foreground">
                    {rows.length === 0 ? "No findings yet." : "No matches."}
                  </TableCell>
                </TableRow>
              ) : (
                pageItems.map((f) => {
                  const rowKey = workspaceFindingRowKey(f);
                  return (
                  <TableRow
                    key={rowKey}
                    className={cn(
                      "cursor-pointer hover:bg-muted/50",
                      activeRowKey === rowKey && "bg-muted/70",
                    )}
                    onClick={() => setActiveRowKey(rowKey)}
                  >
                    <TableCell className="text-sm" onClick={(e) => e.stopPropagation()}>
                      <Link className="hover:underline" to={projectDetailPath(f.project_id)}>
                        {f.project_name}
                      </Link>
                    </TableCell>
                    <TableCell
                      className="max-w-[12rem] truncate text-sm"
                      onClick={(e) => e.stopPropagation()}
                    >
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
                    <TableCell className="max-w-[14rem] truncate font-mono text-xs">
                      {locationLabelFromJson(f.location_json)}
                    </TableCell>
                    <TableCell>
                      <PqcLabelBadge
                        value={normalizePqcLabelFromFinding({
                          pqc_label: f.pqc_label,
                          rule_id: f.rule_id,
                          priority: f.priority,
                          status: f.status,
                        })}
                      />
                    </TableCell>
                    <TableCell>
                      {f.source_scope?.trim() ? (
                        <Badge variant="outline" className="text-xs font-normal">
                          {sourceScopeLabel(f.source_scope)}
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell onClick={(e) => e.stopPropagation()}>
                      <FindingStatusSelect
                        value={normalizeFindingStatus(f.status)}
                        disabled={readOnly || statusSaving}
                        onValueChange={(status) => void onStatusChange(f, status)}
                      />
                    </TableCell>
                  </TableRow>
                  );
                })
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
      <Sheet
        open={activeRowKey !== null}
        onOpenChange={(open) => {
          if (!open) setActiveRowKey(null);
        }}
      >
        <SheetContent side="right" className="w-full gap-0 overflow-hidden p-0 sm:max-w-md">
          {activeFinding ? (
            <FindingDetailPanel
              variant="sheet"
              finding={activeFinding}
              statusDisabled={readOnly || statusSaving}
              onWorkflowChange={(patch) => void onWorkflowChange(patch)}
            />
          ) : null}
        </SheetContent>
      </Sheet>
    </div>
  );
}