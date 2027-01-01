import { useCallback, useEffect, useMemo, useState } from "react";
import { FileJson, FolderKanban } from "lucide-react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { api, type ProjectRow, type ReportRow } from "@/lib/api";
import { formatDateTime } from "@/lib/format-datetime";
import { scanDetailPath } from "@/lib/project-paths";
import { scanVersionLabel } from "@/lib/scan-version";
import { FindingSeverityCounts } from "@/components/finding-severity-counts";
import { PolicyPackBadge } from "@/components/policy-pack-badge";
import { QuantumReadinessBar } from "@/components/quantum-readiness-bar";
import {
  PaginatedTableFooter,
  type TablePageSize,
} from "@/components/paginated-table-footer";
import { TableListToolbar } from "@/components/table-list-toolbar";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DASHBOARD_PATH } from "@/lib/dashboard-nav";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

export function WorkspaceScansPanel({
  projects,
  readOnly = false,
}: {
  projects: ProjectRow[];
  readOnly?: boolean;
}) {
  const [reports, setReports] = useState<ReportRow[]>([]);
  const projectNameById = useMemo(
    () => new Map(projects.map((p) => [p.id, p.name])),
    [projects],
  );
  const projectName = useCallback(
    (r: ReportRow) =>
      r.project_name?.trim() || projectNameById.get(r.project_id) || "—",
    [projectNameById],
  );
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<TablePageSize>(10);

  const refresh = useCallback(async () => {
    const data = await api<{ reports: ReportRow[] }>("/api/reports");
    setReports(data.reports);
  }, []);

  useEffect(() => {
    setLoading(true);
    refresh()
      .catch((e) => toast.error(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, [refresh]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter((r) => {
      const name = (r.display_name ?? r.id).toLowerCase();
      const version = scanVersionLabel(r.scan_version ?? 1).toLowerCase();
      return (
        projectName(r).toLowerCase().includes(q) ||
        name.includes(q) ||
        r.policy_pack.toLowerCase().includes(q) ||
        version.includes(q) ||
        r.import_source.toLowerCase().includes(q) ||
        r.scanned_at.toLowerCase().includes(q)
      );
    });
  }, [reports, query, projectName]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageItems = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);
  const rangeStart = filtered.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, filtered.length);

  useEffect(() => {
    setPage(1);
  }, [query, pageSize]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  return (
    <div className="flex min-h-0 w-full flex-1 flex-col gap-4 overflow-auto">
      <div className="flex flex-row flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-lg font-semibold tracking-tight">Scans</h1>
          <p className="text-sm text-muted-foreground">
            All scan runs across projects — every imported version, newest first.
          </p>
        </div>
        {readOnly ? null : (
          <Button asChild>
            <Link to={DASHBOARD_PATH.import}>
              <FileJson data-icon="inline-start" />
              Import scan
            </Link>
          </Button>
        )}
      </div>
      <div className="flex flex-col gap-4">
        {loading ? (
          <div className="flex flex-col gap-2">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : (
          <>
            {reports.length > 0 ? (
              <TableListToolbar
                searchPlaceholder="Project, scan name, policy…"
                query={query}
                onQueryChange={setQuery}
                searchAriaLabel="Search all scans"
                pageSize={pageSize}
                onPageSizeChange={setPageSize}
              />
            ) : null}
            <div className="overflow-x-auto rounded-md border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Project</TableHead>
                    <TableHead>Scan</TableHead>
                    <TableHead>Version</TableHead>
                    <TableHead>Policy</TableHead>
                    <TableHead>Quantum readiness</TableHead>
                    <TableHead className="text-right">Findings</TableHead>
                    <TableHead>Scanned</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {reports.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="h-32 text-center text-muted-foreground">
                        No scans yet. Import a CBOM from a project or use the API.
                      </TableCell>
                    </TableRow>
                  ) : filtered.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="h-16 text-center text-muted-foreground">
                        No scans match your search.
                      </TableCell>
                    </TableRow>
                  ) : (
                    pageItems.map((r) => (
                      <TableRow key={r.id} className="hover:bg-muted/50">
                        <TableCell className="text-sm font-medium">
                          <Link
                            className="flex min-w-0 items-center gap-2 hover:underline"
                            to={`/projects/${encodeURIComponent(r.project_id)}`}
                          >
                            <FolderKanban
                              className="size-4 shrink-0 text-muted-foreground"
                              aria-hidden
                            />
                            <span className="truncate">{projectName(r)}</span>
                          </Link>
                        </TableCell>
                        <TableCell className="max-w-xs font-medium">
                          <Link
                            className="flex min-w-0 items-center gap-2 hover:underline"
                            to={scanDetailPath(r.project_id, r.id)}
                            title={r.display_name}
                          >
                            <FileJson
                              className="size-4 shrink-0 text-muted-foreground"
                              aria-hidden
                            />
                            <span className="truncate">{r.display_name}</span>
                          </Link>
                        </TableCell>
                        <TableCell className="text-muted-foreground tabular-nums">
                          {scanVersionLabel(r.scan_version ?? 1)}
                        </TableCell>
                        <TableCell>
                          <PolicyPackBadge value={r.policy_pack} />
                        </TableCell>
                        <TableCell className="align-middle">
                          <QuantumReadinessBar score={r.quantum_readiness_score} />
                        </TableCell>
                        <TableCell className="text-right align-middle whitespace-nowrap">
                          <FindingSeverityCounts
                            variant="compact"
                            counts={r.severity_counts ?? {}}
                          />
                        </TableCell>
                        <TableCell
                          className="text-muted-foreground whitespace-nowrap"
                          title={r.scanned_at}
                        >
                          {formatDateTime(r.scanned_at)}
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
            {filtered.length > 0 ? (
              <PaginatedTableFooter
                rangeStart={rangeStart}
                rangeEnd={rangeEnd}
                total={filtered.length}
                page={safePage}
                pageCount={pageCount}
                onPageChange={setPage}
              />
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}