import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft, FileJson, Trash2 } from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { api, type ProjectRow, type ReportRow } from "@/lib/api";
import { formatDateTime } from "@/lib/format-datetime";
import { ImportCbomForm } from "@/components/import-cbom-form";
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
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { TableListToolbar } from "@/components/table-list-toolbar";

export function ProjectScansPanel({
  projects,
  onProjectsChange,
}: {
  projects: ProjectRow[];
  onProjectsChange: () => Promise<void>;
}) {
  const { projectId: paramId } = useParams<{ projectId: string }>();
  const projectId =
    paramId && projectIdFromPathname(`/projects/${paramId}`) ? paramId : null;

  const navigate = useNavigate();
  const project = projects.find((p) => p.id === projectId) ?? null;
  const [reports, setReports] = useState<ReportRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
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

  async function confirmDelete() {
    if (!deleteId) return;
    setPending(true);
    try {
      await api(`/api/reports/${deleteId}`, { method: "DELETE" });
      toast.success("Scan deleted");
      setDeleteId(null);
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
            <Button variant="ghost" size="sm" className="w-fit px-0" asChild>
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
                {project?.description?.trim() || "CBOM scan reports for this project."}
              </CardDescription>
            </div>
          </div>
          {projectId ? (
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
                  searchPlaceholder="Name, policy, source…"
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
                    <TableHead>Scanned</TableHead>
                    <TableHead className="text-right">Findings</TableHead>
                    <TableHead>Policy</TableHead>
                    <TableHead>Source</TableHead>
                    <TableHead className="w-12" />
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
                      <TableCell className="text-muted-foreground" title={r.scanned_at}>
                        {formatDateTime(r.scanned_at)}
                      </TableCell>
                      <TableCell className="text-right tabular-nums">{r.findings_count}</TableCell>
                      <TableCell className="text-muted-foreground">{r.policy_pack}</TableCell>
                      <TableCell className="text-muted-foreground">{r.import_source}</TableCell>
                      <TableCell className="text-right" onClick={(e) => e.stopPropagation()}>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          aria-label="Delete scan"
                          onClick={() => setDeleteId(r.id)}
                        >
                          <Trash2 />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))}
                  {reports.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={6} className="h-32">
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
                      <TableCell colSpan={6} className="h-24 text-center text-muted-foreground">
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
            <ImportCbomForm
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

      <AlertDialog open={deleteId !== null} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete scan?</AlertDialogTitle>
            <AlertDialogDescription>This cannot be undone.</AlertDialogDescription>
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