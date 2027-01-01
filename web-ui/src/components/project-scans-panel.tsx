import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, FileJson, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { api, type ProjectRow, type ReportRow } from "@/lib/api";
import { formatDateTime } from "@/lib/format-datetime";
import { ImportProjectBody } from "@/components/import-project-body";
import { projectIdFromPathname, scanDetailPath } from "@/lib/project-paths";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import {
  PaginatedTableFooter,
  type TablePageSize,
} from "@/components/paginated-table-footer";
import { FindingSeverityCounts } from "@/components/finding-severity-counts";
import { QuantumReadinessBar } from "@/components/quantum-readiness-bar";
import { TableListToolbar } from "@/components/table-list-toolbar";

export function ProjectScansPanel({
  projects,
  onProjectsChange,
  readOnly = false,
}: {
  projects: ProjectRow[];
  onProjectsChange: () => Promise<void>;
  readOnly?: boolean;
}) {
  const { projectId: paramId } = useParams<{ projectId: string }>();
  const projectId =
    paramId && projectIdFromPathname(`/projects/${paramId}`) ? paramId : null;

  const navigate = useNavigate();
  const project = projects.find((p) => p.id === projectId) ?? null;
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteTarget, setDeleteTarget] = useState<{
    report_id: string;
    scan_series_id: string;
    display_name: string;
    version_count?: number;
  } | null>(null);
  const [pending, setPending] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ReportRow | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [renamePending, setRenamePending] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<TablePageSize>(10);

  const filteredReports = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return reports;
    return reports.filter(
      (r) =>
        r.display_name.toLowerCase().includes(q) ||
        r.policy_pack.toLowerCase().includes(q) ||
        r.import_source.toLowerCase().includes(q) ||
        r.scanned_at.toLowerCase().includes(q),
    );
  }, [reports, query]);

  const pageCount = Math.max(1, Math.ceil(filteredReports.length / pageSize));
  const safePage = Math.min(page, pageCount);
  const pageItems = filteredReports.slice(
    (safePage - 1) * pageSize,
    safePage * pageSize,
  );
  const rangeStart = filteredReports.length === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = Math.min(safePage * pageSize, filteredReports.length);

  useEffect(() => {
    setPage(1);
  }, [query, pageSize]);

  useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  const refreshReports = useCallback(async () => {
    if (!projectId) return;
    const data = await api<{ reports: ReportRow[] }>(
      `/api/reports?project_id=${encodeURIComponent(projectId)}`,
    );
    setReports(data.reports);
  }, [projectId]);

  useEffect(() => {
    if (!projectId) {
      setLoading(false);
      return;
    }
    setLoading(true);
    refreshReports()
      .catch((e) => toast.error(e instanceof Error ? e.message : String(e)))
      .finally(() => setLoading(false));
  }, [projectId, refreshReports]);

  if (!projectId) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Invalid project</CardTitle>
          <CardDescription>Project id in the URL is not valid.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" asChild>
            <Link to="/projects">
              <ArrowLeft data-icon="inline-start" />
              All projects
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  if (!project && !loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Project not found</CardTitle>
        </CardHeader>
        <CardContent>
          <Button variant="outline" asChild>
            <Link to="/projects">
              <ArrowLeft data-icon="inline-start" />
              All projects
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  async function confirmRename() {
    if (!renameTarget) return;
    const displayName = renameValue.trim();
    if (!displayName) {
      toast.error("Name is required.");
      return;
    }
    const reportId = renameTarget.series_root_report_id?.trim() || renameTarget.id;
    setRenamePending(true);
    try {
      const res = await api<{ id: string; display_name: string }>(
        `/api/reports/${encodeURIComponent(reportId)}`,
        { method: "PATCH", body: JSON.stringify({ display_name: displayName }) },
      );
      setReports((prev) =>
        prev.map((row) =>
          row.id === renameTarget.id ? { ...row, display_name: res.display_name } : row,
        ),
      );
      toast.success("Scan renamed.");
      setRenameTarget(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setRenamePending(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget || !projectId) return;
    setPending(true);
    try {
      const seriesId = deleteTarget.scan_series_id?.trim();
      const path =
        seriesId && seriesId.length > 0
          ? `/api/scan-series/${encodeURIComponent(seriesId)}?project_id=${encodeURIComponent(projectId)}`
          : `/api/reports/${encodeURIComponent(deleteTarget.report_id)}`;
      await api(path, { method: "DELETE" });
      toast.success("Scan deleted");
      setDeleteTarget(null);
      await refreshReports();
      await onProjectsChange();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Card>
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <Button variant="ghost" size="sm" className="w-fit" asChild>
              <Link to="/projects">
                <ArrowLeft data-icon="inline-start" />
                Projects
              </Link>
            </Button>
            <div>
              <CardTitle>
                Project: {project?.name ?? "…"}
              </CardTitle>
              <CardDescription>
                {project?.description?.trim() ||
                  "One row per scan source; newer imports use Import new version inside the scan."}
              </CardDescription>
            </div>
          </div>
          {projectId && !readOnly ? (
            <Button type="button" onClick={() => setImportOpen(true)}>
              <FileJson data-icon="inline-start" />
              Import scan
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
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
                  searchPlaceholder="Name, policy…"
                  query={query}
                  onQueryChange={setQuery}
                  searchAriaLabel="Search scans"
                  pageSize={pageSize}
                  onPageSizeChange={setPageSize}
                />
              ) : null}
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead className="text-right tabular-nums">Versions</TableHead>
                    <TableHead>Quantum readiness</TableHead>
                    <TableHead className="text-right">Findings</TableHead>
                    <TableHead>Policy</TableHead>
                    <TableHead>Scanned</TableHead>
                    {readOnly ? null : <TableHead className="w-12" />}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {pageItems.map((r) => (
                  <TableRow
                    key={r.id}
                    className="cursor-pointer"
                    onClick={() => {
                      if (projectId) navigate(scanDetailPath(projectId, r.id));
                    }}
                  >
                      <TableCell className="max-w-xs font-medium">
                        <span className="flex min-w-0 items-center gap-2">
                          <FileJson
                            className="size-4 shrink-0 text-muted-foreground"
                            aria-hidden
                          />
                          <span className="truncate">{r.display_name}</span>
                        </span>
                      </TableCell>
                      <TableCell className="text-right text-muted-foreground tabular-nums">
                        {r.version_count ?? 1}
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
                      <TableCell className="text-muted-foreground">{r.policy_pack}</TableCell>
                      <TableCell className="text-muted-foreground" title={r.scanned_at}>
                        {formatDateTime(r.scanned_at)}
                      </TableCell>
                      {readOnly ? null : (
                        <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon-sm"
                                aria-label={`Actions for ${r.display_name}`}
                              >
                                <MoreHorizontal />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end" className="min-w-[10rem]">
                              <DropdownMenuItem
                                onSelect={() => {
                                  setRenameTarget(r);
                                  setRenameValue(r.display_name);
                                }}
                              >
                                <Pencil className="size-4" />
                                Rename
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                variant="destructive"
                                onSelect={() =>
                                  setDeleteTarget({
                                    report_id: r.id,
                                    scan_series_id: r.scan_series_id ?? r.id,
                                    display_name: r.display_name,
                                    version_count: r.version_count,
                                  })
                                }
                              >
                                <Trash2 className="size-4" />
                                Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                  {reports.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} className="h-32">
                        <div className="flex flex-col items-center justify-center gap-3 text-center">
                          <p className="text-muted-foreground">
                            No scans yet. Import a scan file or use the API for this project.
                          </p>
                          {projectId ? (
                            <Button
                              variant="outline"
                              type="button"
                              onClick={() => setImportOpen(true)}
                            >
                              <FileJson data-icon="inline-start" />
                              Import scan
                            </Button>
                          ) : null}
                        </div>
                      </TableCell>
                    </TableRow>
                  )}
                  {reports.length > 0 && filteredReports.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                        No scans match your search.
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
              <PaginatedTableFooter
                rangeStart={rangeStart}
                rangeEnd={rangeEnd}
                total={filteredReports.length}
                page={safePage}
                pageCount={pageCount}
                onPageChange={setPage}
              />
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={importOpen} onOpenChange={setImportOpen}>
        <DialogContent className="max-h-[min(90vh,40rem)] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Import scan</DialogTitle>
            <DialogDescription>Upload a scan report file (.json) for this project.</DialogDescription>
          </DialogHeader>
          {projectId ? (
            <ImportProjectBody
              key={importOpen ? "open" : "closed"}
              projectId={projectId}
              fieldIdPrefix="project-import"
              onImported={async () => {
                await refreshReports();
                await onProjectsChange();
              }}
              onDone={() => setImportOpen(false)}
            />
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={renameTarget !== null}
        onOpenChange={(open) => {
          if (!open && !renamePending) setRenameTarget(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename scan</DialogTitle>
            <DialogDescription>
              Display name for this scan source (all versions share this label).
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="project-scan-rename">Name</FieldLabel>
              <Input
                id="project-scan-rename"
                value={renameValue}
                disabled={renamePending}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void confirmRename();
                }}
              />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={renamePending}
              onClick={() => setRenameTarget(null)}
            >
              Cancel
            </Button>
            <Button type="button" disabled={renamePending} onClick={() => void confirmRename()}>
              {renamePending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => !open && setDeleteTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete scan?</AlertDialogTitle>
            <AlertDialogDescription>
              {deleteTarget?.version_count && deleteTarget.version_count > 1
                ? `Remove “${deleteTarget.display_name}” and all ${deleteTarget.version_count} versions. This cannot be undone.`
                : `Remove “${deleteTarget?.display_name ?? "this scan"}”. This cannot be undone.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={pending}
              onClick={(e) => {
                e.preventDefault();
                void confirmDelete();
              }}
            >
              {pending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}