import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  Download,
  FileJson,
  GitBranch,
  MoreVertical,
  Pencil,
  Trash2,
} from "lucide-react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { toast } from "sonner";
import { api, type ProjectRow, type ScanTarget } from "@/lib/api";
import { FindingDetailPanel } from "@/components/finding-detail-panel";
import { FindingSeverityDonutCard } from "@/components/finding-severity-donut-card";
import { PolicyPackBadge, ScanSeriesRootBadge } from "@/components/policy-pack-badge";
import { FindingSeverityCounts } from "@/components/finding-severity-counts";
import { IssueListPanel, type IssueListPanelItem } from "@/components/issue-list-panel";
import {
  findingPostQuantumImpactKey,
  findingSourceScopeKeyFromDetail,
  formatFindingJsonList,
  locationLabelFromJson,
} from "@/lib/finding-display";
import {
  POST_QUANTUM_IMPACT_LABEL,
  POST_QUANTUM_IMPACT_ORDER,
  SOURCE_SCOPE_LABEL,
  SOURCE_SCOPE_ORDER,
} from "@/lib/dimension-display";
import {
  findingStatusLabel,
  normalizeFindingStatus,
  type FindingWorkflowStatusValue,
} from "@/lib/finding-status";
import type { FindingWorkflowPatch } from "@/lib/finding-workflow";
import type { IssueListBulkAction } from "@/lib/issue-bulk-action";
import { formatDateTime } from "@/lib/format-datetime";
import { ImportCbomForm } from "@/components/import-cbom-form";
import { projectDetailPath, scanDetailPath, scanRouteFromPathname } from "@/lib/project-paths";
import { scanVersionLabel } from "@/lib/scan-version";
import {
  scanTargetPathForDisplay,
  scanTargetUrlForDisplay,
} from "@/lib/scan-target-display";
import {
  displayPriorityForFinding,
  PRIORITY_FILTER_ORDER,
  priorityFilterLabel,
} from "@/lib/priority";
import { displaySeverity } from "@/lib/severity";
import {
  normalizePqcLabelFromFinding,
  PQC_LABEL_ORDER,
  pqcLabelDisplay,
  type PqcLabel,
} from "@/lib/pqc-label";
import type { ScanFindingRow } from "@/lib/scan-finding";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardAction,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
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
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { QuantumReadinessBreakdownBar } from "@/components/quantum-readiness-breakdown";
import { cn } from "cn";

const VERSIONS_PER_PAGE = 5;

/** Shared label|value tracks so row 1 (Policy/Tool/Versions) lines up with row 2 (Path/Url/Severity). */
const SCAN_META_GRID_CLASS =
  "grid min-w-0 gap-x-3 gap-y-0 text-sm grid-cols-[5.5rem_minmax(0,1fr)] sm:grid-cols-[5.5rem_minmax(0,1fr)_5.5rem_minmax(0,1fr)] sm:gap-x-8 lg:grid-cols-[5.5rem_minmax(0,1fr)_5.5rem_minmax(0,1fr)_5.5rem_minmax(0,1fr)]";

function ScanMetaField({
  label,
  children,
  valueClassName,
}: {
  label: string;
  children: ReactNode;
  valueClassName?: string;
}) {
  return (
    <>
      <div className="shrink-0 py-1.5 text-muted-foreground">{label}</div>
      <div
        className={cn(
          "min-w-0 max-w-full py-1.5 [overflow-wrap:anywhere]",
          valueClassName,
        )}
      >
        {children}
      </div>
    </>
  );
}

function ScanMetaRow({
  label,
  children,
  className,
}: {
  label: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid gap-0.5 py-1.5 text-sm sm:grid-cols-[5.5rem_minmax(0,1fr)] sm:gap-3",
        className,
      )}
    >
      <div className="text-muted-foreground">{label}</div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

type SeriesVersionRow = {
  id: string;
  scan_version: number;
  scanned_at: string;
  policy_pack: string;
  display_name?: string | null;
};

type ReportDetail = {
  series_versions?: SeriesVersionRow[];
  series_root_policy_pack?: string | null;
  report: {
    id: string;
    project_id: string;
    display_name: string;
    scan_version: number;
    scanned_at: string;
    policy_pack: string;
    findings_count: number;
    target: ScanTarget;
    tool_name: string;
    tool_version: string;
    import_source: string;
    quantum_readiness_score?: number | null;
  };
  findings: ScanFindingRow[];
};

export function ScanDetailPanel({
  projects,
  readOnly = false,
}: {
  projects: ProjectRow[];
  readOnly?: boolean;
}) {
  const navigate = useNavigate();
  const { projectId: paramProjectId, scanId: paramScanId } = useParams<{
    projectId: string;
    scanId: string;
  }>();
  const route = useMemo(
    () =>
      paramProjectId && paramScanId
        ? scanRouteFromPathname(`/projects/${paramProjectId}/scan/${paramScanId}`)
        : null,
    [paramProjectId, paramScanId],
  );
  const routeProjectId = route?.projectId;
  const routeScanId = route?.scanId;

  const project = projects.find((p) => p.id === routeProjectId) ?? null;
  const [detail, setDetail] = useState<ReportDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [statusSaving, setStatusSaving] = useState(false);
  const [activeFindingId, setActiveFindingId] = useState<string | null>(null);
  const [deleteVersion, setDeleteVersion] = useState<{
    id: string;
    scan_version: number;
  } | null>(null);
  const [versionDeletePending, setVersionDeletePending] = useState(false);
  const [versionImportOpen, setVersionImportOpen] = useState(false);
  const [versionListPage, setVersionListPage] = useState(1);
  const [baselineExportPending, setBaselineExportPending] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState("");
  const [renamePending, setRenamePending] = useState(false);

  const applyFindingPatch = useCallback(
    (
      findingId: string,
      res: { status: string; detail_json: string | null },
    ) => {
      setDetail((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          findings: prev.findings.map((f) =>
            f.finding_id === findingId
              ? { ...f, status: res.status, detail_json: res.detail_json }
              : f,
          ),
        };
      });
    },
    [],
  );

  const patchFinding = useCallback(
    async (
      findingId: string,
      body: FindingWorkflowPatch | { status: FindingWorkflowStatusValue },
    ): Promise<boolean> => {
      if (!routeScanId) return false;
      setStatusSaving(true);
      try {
        const res = await api<{
          status: string;
          detail_json: string | null;
        }>(`/api/reports/${routeScanId}/findings/${findingId}`, {
          method: "PATCH",
          body: JSON.stringify(body),
        });
        applyFindingPatch(findingId, res);
        return true;
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
        return false;
      } finally {
        setStatusSaving(false);
      }
    },
    [applyFindingPatch, routeScanId],
  );

  const handleFindingStatusChange = useCallback(
    async (findingId: string, status: FindingWorkflowStatusValue) => {
      await patchFinding(findingId, { status });
    },
    [patchFinding],
  );

  const handleFindingWorkflowChange = useCallback(
    async (findingId: string, patch: FindingWorkflowPatch) => {
      const saved = await patchFinding(findingId, patch);
      if (saved) toast.success("Finding status updated");
    },
    [patchFinding],
  );

  const handleBulkAction = useCallback(
    async (findingIds: string[], action: IssueListBulkAction) => {
      if (!routeScanId || !detail || findingIds.length === 0) return;
      setStatusSaving(true);
      try {
        if (action.kind === "delete") {
          for (const findingId of findingIds) {
            await api(`/api/reports/${routeScanId}/findings/${findingId}`, {
              method: "DELETE",
            });
          }
          const removed = new Set(findingIds);
          setDetail((prev) => {
            if (!prev) return prev;
            const findings = prev.findings.filter((f) => !removed.has(f.finding_id));
            return {
              ...prev,
              report: { ...prev.report, findings_count: findings.length },
              findings,
            };
          });
          setActiveFindingId((current) =>
            current && removed.has(current) ? null : current,
          );
          toast.success(`Deleted ${findingIds.length} finding(s).`);
          return;
        }

        for (const findingId of findingIds) {
          const row = detail.findings.find((f) => f.finding_id === findingId);
          if (!row) continue;
          if (action.kind === "status") {
            const body: FindingWorkflowPatch = {
              status: action.status,
              accepted_risk_expires_at:
                action.status === "accepted_risk"
                  ? action.accepted_risk_expires_at ?? null
                  : null,
            };
            const res = await api<{
              status: string;
              detail_json: string | null;
            }>(`/api/reports/${routeScanId}/findings/${findingId}`, {
              method: "PATCH",
              body: JSON.stringify(body),
            });
            applyFindingPatch(findingId, res);
          } else if (action.kind === "comment") {
            const res = await api<{
              status: string;
              detail_json: string | null;
            }>(`/api/reports/${routeScanId}/findings/${findingId}`, {
              method: "PATCH",
              body: JSON.stringify({
                status: normalizeFindingStatus(row.status),
                workflow_note: action.workflow_note,
              }),
            });
            applyFindingPatch(findingId, res);
          }
        }
        toast.success(`Updated ${findingIds.length} finding(s).`);
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
        throw e;
      } finally {
        setStatusSaving(false);
      }
    },
    [applyFindingPatch, detail, routeScanId],
  );

  useEffect(() => {
    if (!routeProjectId || !routeScanId) {
      setDetail(null);
      setLoading(false);
      return;
    }
    let active = true;
    setLoading(true);
    setActiveFindingId(null);
    api<ReportDetail>(`/api/reports/${routeScanId}`)
      .then((doc) => {
        if (!active) return;
        if (doc.report.project_id !== routeProjectId) {
          throw new Error("Scan does not belong to this project");
        }
        setDetail(doc);
      })
      .catch((e) => {
        if (active) toast.error(e instanceof Error ? e.message : String(e));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [routeProjectId, routeScanId]);

  const findingById = useMemo(() => {
    const map = new Map<string, ScanFindingRow>();
    for (const f of detail?.findings ?? []) {
      map.set(f.finding_id, f);
    }
    return map;
  }, [detail]);

  const activeFinding = activeFindingId ? (findingById.get(activeFindingId) ?? null) : null;

  useEffect(() => {
    if (!activeFindingId) return;
    if (!findingById.has(activeFindingId)) {
      setActiveFindingId(null);
    }
  }, [activeFindingId, findingById]);

  const findingItems: IssueListPanelItem[] = useMemo(() => {
    if (!detail) return [];
    return detail.findings.map((f) => ({
      id: f.finding_id,
      priority: displayPriorityForFinding(f),
      severity: displaySeverity(f.severity, f.priority),
      pqcLabel: normalizePqcLabelFromFinding({
        ...f,
        rule_id: f.rule_id,
      }),
      location: locationLabelFromJson(f.location_json),
      algorithm: f.algorithm?.trim() || "—",
      violation: formatFindingJsonList(f.policy_violations_json),
      recommend: formatFindingJsonList(f.recommended_json),
      status: normalizeFindingStatus(f.status),
      sourceScopeKey: findingSourceScopeKeyFromDetail(f.detail_json) ?? "",
      postQuantumImpactKey: findingPostQuantumImpactKey(f.post_quantum_impact) ?? "",
    }));
  }, [detail]);

  const findingSeverityCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const item of findingItems) {
      counts[item.severity] = (counts[item.severity] ?? 0) + 1;
    }
    return counts;
  }, [findingItems]);

  const targetPathDisplay = useMemo(
    () => scanTargetPathForDisplay(detail?.report.target),
    [detail?.report.target],
  );
  const targetUrlDisplay = useMemo(
    () => scanTargetUrlForDisplay(detail?.report.target),
    [detail?.report.target],
  );

  const priorities = useMemo(() => {
    const present = new Set(
      detail?.findings.map((f) => displayPriorityForFinding(f)) ?? [],
    );
    const ranked = PRIORITY_FILTER_ORDER.filter((p) => present.has(p));
    for (const p of present) {
      if (!ranked.includes(p as (typeof PRIORITY_FILTER_ORDER)[number])) {
        ranked.push(p as (typeof PRIORITY_FILTER_ORDER)[number]);
      }
    }
    return ["all", ...ranked];
  }, [detail]);

  const severities = useMemo(() => {
    const order = ["critical", "high", "medium", "low", "info"];
    const present = new Set(
      detail?.findings
        .map((f) => displaySeverity(f.severity, f.priority))
        .filter((s) => s && s !== "—") ?? [],
    );
    const ranked = order.filter((s) => present.has(s));
    for (const s of present) {
      if (!ranked.includes(s)) ranked.push(s);
    }
    return ["all", ...ranked];
  }, [detail]);

  const pqcLabels = useMemo(() => {
    const present = new Set<PqcLabel>(
      detail?.findings.map((f) =>
        normalizePqcLabelFromFinding({ ...f, rule_id: f.rule_id }),
      ) ?? [],
    );
    const ranked = PQC_LABEL_ORDER.filter((s) => present.has(s));
    return ["all", ...ranked];
  }, [detail]);

  const workflowStatuses = useMemo(() => {
    const order: FindingWorkflowStatusValue[] = [
      "open",
      "in_progress",
      "resolved",
      "accepted_risk",
      "false_positive",
      "compliant",
    ];
    const present = new Set(
      detail?.findings.map((f) => normalizeFindingStatus(f.status)) ?? [],
    );
    const ranked = order.filter((s) => present.has(s));
    for (const s of present) {
      if (!ranked.includes(s)) ranked.push(s);
    }
    return ["all", ...ranked];
  }, [detail]);

  const sourceScopes = useMemo(() => {
    const present = new Set<string>();
    for (const f of detail?.findings ?? []) {
      const key = findingSourceScopeKeyFromDetail(f.detail_json);
      if (key) present.add(key);
    }
    const ranked = SOURCE_SCOPE_ORDER.filter((k) => present.has(k));
    return ["all", ...ranked];
  }, [detail]);

  const postQuantumImpacts = useMemo(() => {
    const present = new Set<string>();
    for (const f of detail?.findings ?? []) {
      const key = findingPostQuantumImpactKey(f.post_quantum_impact);
      if (key) present.add(key);
    }
    const ranked = POST_QUANTUM_IMPACT_ORDER.filter((k) => present.has(k));
    return ["all", ...ranked];
  }, [detail]);

  const versionOptions = useMemo((): SeriesVersionRow[] => {
    if (!detail) return [];
    if (detail.series_versions?.length) return detail.series_versions;
    return [
      {
        id: detail.report.id,
        scan_version: detail.report.scan_version ?? 1,
        scanned_at: detail.report.scanned_at,
        policy_pack: detail.report.policy_pack,
        display_name: detail.report.display_name,
      },
    ];
  }, [detail]);

  const seriesRoot = useMemo(() => {
    if (versionOptions.length === 0) return null;
    return versionOptions.find((v) => v.scan_version === 1) ?? versionOptions[0]!;
  }, [versionOptions]);

  const scanDisplayName = useMemo(() => {
    const fromRoot = seriesRoot?.display_name?.trim();
    if (fromRoot) return fromRoot;
    const fromReport = detail?.report.display_name?.trim();
    if (fromReport) return fromReport;
    return "Scan";
  }, [detail?.report.display_name, seriesRoot]);

  const openRenameScan = useCallback(() => {
    setRenameValue(scanDisplayName);
    setRenameOpen(true);
  }, [scanDisplayName]);

  const confirmRenameScan = useCallback(async () => {
    if (!seriesRoot) return;
    const displayName = renameValue.trim();
    if (!displayName) {
      toast.error("Name is required.");
      return;
    }
    setRenamePending(true);
    try {
      const res = await api<{ id: string; display_name: string }>(
        `/api/reports/${encodeURIComponent(seriesRoot.id)}`,
        { method: "PATCH", body: JSON.stringify({ display_name: displayName }) },
      );
      setDetail((prev) => {
        if (!prev) return prev;
        const series_versions = prev.series_versions?.map((row) =>
          row.scan_version === 1 ? { ...row, display_name: res.display_name } : row,
        );
        const report =
          prev.report.scan_version === 1
            ? { ...prev.report, display_name: res.display_name }
            : prev.report;
        return { ...prev, report, series_versions };
      });
      toast.success("Scan renamed.");
      setRenameOpen(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setRenamePending(false);
    }
  }, [renameValue, seriesRoot]);

  const versionPageCount = Math.max(1, Math.ceil(versionOptions.length / VERSIONS_PER_PAGE));
  const versionPageStart = (versionListPage - 1) * VERSIONS_PER_PAGE;
  const versionPageItems = useMemo(
    () => versionOptions.slice(versionPageStart, versionPageStart + VERSIONS_PER_PAGE),
    [versionOptions, versionPageStart],
  );

  useEffect(() => {
    const idx = versionOptions.findIndex((v) => v.id === routeScanId);
    if (idx >= 0) {
      setVersionListPage(Math.floor(idx / VERSIONS_PER_PAGE) + 1);
    }
  }, [routeScanId, versionOptions]);

  useEffect(() => {
    if (versionListPage > versionPageCount) {
      setVersionListPage(versionPageCount);
    }
  }, [versionListPage, versionPageCount]);

  if (!route) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Invalid scan URL</CardTitle>
        </CardHeader>
      </Card>
    );
  }

  const backHref = projectDetailPath(routeProjectId);

  async function confirmDeleteVersion() {
    if (!deleteVersion || !routeProjectId) return;
    setVersionDeletePending(true);
    try {
      const res = await api<{
        seriesRemoved?: boolean;
        navigateToReportId?: string | null;
      }>(`/api/reports/${encodeURIComponent(deleteVersion.id)}?scope=version`, {
        method: "DELETE",
      });
      toast.success(`Deleted ${scanVersionLabel(deleteVersion.scan_version)}`);
      setDeleteVersion(null);
      if (res.seriesRemoved) {
        navigate(projectDetailPath(routeProjectId));
        return;
      }
      const nextId = res.navigateToReportId;
      if (nextId && nextId !== routeScanId) {
        navigate(scanDetailPath(routeProjectId, nextId));
        return;
      }
      if (routeScanId) {
        const doc = await api<ReportDetail>(`/api/reports/${routeScanId}`);
        setDetail(doc);
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setVersionDeletePending(false);
    }
  }

  const seriesImportParentId =
    versionOptions.length > 0
      ? versionOptions.reduce((max, v) => (v.scan_version > max.scan_version ? v : max)).id
      : routeScanId;

  async function exportBaseline() {
    if (!routeScanId) return;
    setBaselineExportPending(true);
    try {
      const res = await fetch(`/api/reports/${encodeURIComponent(routeScanId)}/baseline`, {
        credentials: "include",
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(data.error ?? res.statusText);
      }
      const blob = await res.blob();
      const cd = res.headers.get("Content-Disposition") ?? "";
      const match = /filename="([^"]+)"/.exec(cd);
      const filename = match?.[1] ?? "ypqc-baseline.json";
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = filename;
      anchor.click();
      URL.revokeObjectURL(url);
      toast.success("Baseline exported");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : String(e));
    } finally {
      setBaselineExportPending(false);
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,8fr)_minmax(0,2fr)] sm:items-start">
        <div className="flex min-w-0 flex-col gap-4">
        <Card className="min-w-0">
        <CardHeader className="gap-3 border-b">
          <Button variant="ghost" size="sm" className="w-fit" asChild>
            <Link to={backHref}>
              <ArrowLeft data-icon="inline-start" />
              {project?.name ?? "Project"}
            </Link>
          </Button>
          {loading ? (
            <Skeleton className="h-8 w-64" />
          ) : (
            <div className="flex min-w-0 items-start justify-between gap-3">
              <CardTitle className="min-w-0 flex-1 text-base leading-snug break-all">
                {scanDisplayName}
              </CardTitle>
              {detail && routeScanId ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 shrink-0 gap-1 px-2 text-xs"
                  disabled={baselineExportPending}
                  onClick={() => void exportBaseline()}
                >
                  <Download className="size-3.5" />
                  {baselineExportPending ? "Exporting…" : "Export baseline"}
                </Button>
              ) : null}
            </div>
          )}
        </CardHeader>
        {loading ? (
          <CardContent className="pt-4">
            <Skeleton className="mb-2 h-4 w-48" />
            <Skeleton className="h-4 w-40" />
          </CardContent>
        ) : detail ? (
          <CardContent className="pt-4">
            <div className={SCAN_META_GRID_CLASS}>
              <ScanMetaField label="Policy">{detail.report.policy_pack || "—"}</ScanMetaField>
              <ScanMetaField label="Tool">
                <span
                  className="font-mono text-xs leading-relaxed"
                  title={`${detail.report.tool_name} ${detail.report.tool_version}`.trim()}
                >
                  {detail.report.tool_name} {detail.report.tool_version}
                </span>
              </ScanMetaField>
              <ScanMetaField label="Versions">
                <span className="tabular-nums">{versionOptions.length}</span>
              </ScanMetaField>
            </div>
            <div className={cn(SCAN_META_GRID_CLASS, "mt-1 border-t pt-2")}>
              {targetPathDisplay ? (
                <ScanMetaField label="Path">
                  <span className="font-mono text-xs leading-relaxed break-all">
                    {targetPathDisplay}
                  </span>
                </ScanMetaField>
              ) : null}
              {targetUrlDisplay ? (
                <ScanMetaField label="Url">
                  <span className="font-mono text-xs leading-relaxed break-all">
                    {targetUrlDisplay}
                  </span>
                </ScanMetaField>
              ) : null}
              <ScanMetaField label="Severity" valueClassName="flex flex-wrap items-center">
                <FindingSeverityCounts counts={findingSeverityCounts} variant="labeled" />
              </ScanMetaField>
            </div>
            <div className="mt-3 border-t pt-3">
              <QuantumReadinessBreakdownBar
                findings={detail.findings}
                scoreFromReport={detail.report.quantum_readiness_score}
              />
            </div>
          </CardContent>
        ) : null}
        </Card>

        {loading ? (
          <Skeleton className="h-96 w-full" />
        ) : detail ? (
          <>
            <IssueListPanel
              items={findingItems}
              showSeveritySummary={false}
              searchPlaceholder="Severity, location, algorithm, PQC, violations…"
              filterOptions={priorities.map((p) => ({
                value: p,
                label: p === "all" ? "All" : priorityFilterLabel(p),
              }))}
              severityFilterOptions={severities.map((s) => ({
                value: s,
                label: s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1),
              }))}
              pqcFilterOptions={pqcLabels.map((s) => ({
                value: s,
                label: s === "all" ? "All" : pqcLabelDisplay(s),
              }))}
              statusFilterOptions={workflowStatuses.map((s) => ({
                value: s,
                label: s === "all" ? "All" : findingStatusLabel(s),
              }))}
              sourceScopeFilterOptions={sourceScopes.map((key) => ({
                value: key,
                label:
                  key === "all"
                    ? "All"
                    : SOURCE_SCOPE_LABEL[key as (typeof SOURCE_SCOPE_ORDER)[number]],
              }))}
              postQuantumImpactFilterOptions={postQuantumImpacts.map((key) => ({
                value: key,
                label:
                  key === "all"
                    ? "All"
                    : POST_QUANTUM_IMPACT_LABEL[key as (typeof POST_QUANTUM_IMPACT_ORDER)[number]],
              }))}
              onStatusChange={readOnly ? undefined : handleFindingStatusChange}
              statusChangeDisabled={readOnly || statusSaving}
              onBulkAction={readOnly ? undefined : handleBulkAction}
              activeFindingId={activeFindingId}
              onFindingClick={setActiveFindingId}
            />
            <Sheet
              open={activeFindingId !== null}
              onOpenChange={(open) => {
                if (!open) setActiveFindingId(null);
              }}
            >
              <SheetContent side="right" className="w-full gap-0 overflow-hidden p-0 sm:max-w-md">
                {activeFinding ? (
                  <FindingDetailPanel
                    variant="sheet"
                    finding={activeFinding}
                    statusDisabled={readOnly || statusSaving}
                    onWorkflowChange={(patch) =>
                      handleFindingWorkflowChange(activeFinding.finding_id, patch)
                    }
                  />
                ) : null}
              </SheetContent>
            </Sheet>
          </>
        ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-4 sm:sticky sm:top-4 sm:self-start">
        <Card className="flex min-w-0 flex-col">
          <CardHeader className="border-b">
            <CardTitle>Scan history</CardTitle>
            {routeProjectId && seriesImportParentId && !loading && !readOnly ? (
              <CardAction className="row-span-1 self-center">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-6 gap-1 px-1.5 text-xs leading-snug"
                  onClick={() => setVersionImportOpen(true)}
                >
                  <FileJson data-icon="inline-start" />
                  Import scan
                </Button>
              </CardAction>
            ) : null}
            <CardDescription className="col-span-2 text-xs leading-snug">
              Browse and explore scan history.
            </CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            {loading ? (
              <div className="flex flex-col gap-2">
                <Skeleton className="h-14 w-full" />
                <Skeleton className="h-14 w-full" />
              </div>
            ) : (
              <nav aria-label="Scan version series" className="min-h-0 flex-1">
                <ol className="relative flex flex-col gap-0">
                  {versionPageItems.map((v, index) => {
                    const globalIndex = versionPageStart + index;
                    const active = v.id === routeScanId;
                    const isRoot = v.scan_version === 1;
                    const isLast = globalIndex === versionOptions.length - 1;
                    return (
                      <li key={v.id} className="relative flex gap-2">
                        <div
                          className="flex w-5 shrink-0 flex-col items-center"
                          aria-hidden
                        >
                          {!isRoot ? (
                            <div className="h-2 w-px bg-border" />
                          ) : null}
                          <div
                            className={cn(
                              "z-10 size-2 shrink-0 rounded-full border-2 bg-background",
                              active ? "border-primary bg-primary" : "border-muted-foreground/40",
                            )}
                          />
                          {!isLast ? (
                            <div className="min-h-6 w-px flex-1 bg-border" />
                          ) : null}
                        </div>
                        <div
                          className={cn(
                            "mb-2 flex min-w-0 flex-1 items-center gap-0.5 rounded-lg pr-1 text-sm",
                            active && "bg-muted ring-1 ring-border",
                          )}
                        >
                          <Link
                            to={scanDetailPath(routeProjectId, v.id)}
                            className={cn(
                              "flex min-w-0 flex-1 flex-col gap-0.5 rounded-lg px-2 py-1.5 transition-colors",
                              active ? "font-medium" : "hover:bg-muted/60",
                            )}
                          >
                            <span className="flex min-w-0 flex-wrap items-center gap-1.5 tabular-nums">
                              {isRoot ? (
                                <GitBranch className="size-3.5 shrink-0 text-muted-foreground" />
                              ) : null}
                              {scanVersionLabel(v.scan_version)}
                              {isRoot ? <ScanSeriesRootBadge /> : null}
                              {v.policy_pack ? <PolicyPackBadge value={v.policy_pack} /> : null}
                            </span>
                            <time
                              className="text-muted-foreground text-xs"
                              dateTime={v.scanned_at}
                              title={v.scanned_at}
                            >
                              {formatDateTime(v.scanned_at)}
                            </time>
                          </Link>
                          {!readOnly && !isRoot ? (
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon-sm"
                                  className="shrink-0 text-muted-foreground"
                                  aria-label={`Actions for ${scanVersionLabel(v.scan_version)}`}
                                >
                                  <MoreVertical className="size-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="min-w-[11rem]">
                                <DropdownMenuItem onSelect={openRenameScan}>
                                  <Pencil className="size-4" />
                                  Rename
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  variant="destructive"
                                  onSelect={() =>
                                    setDeleteVersion({
                                      id: v.id,
                                      scan_version: v.scan_version,
                                    })
                                  }
                                >
                                  <Trash2 className="size-4" />
                                  Delete
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          ) : null}
                        </div>
                      </li>
                    );
                  })}
                </ol>
                {versionPageCount > 1 ? (
                  <div className="mt-3 flex justify-center border-t pt-3">
                    <Pagination className="mx-0 w-auto" aria-label="Version pages">
                      <PaginationContent>
                        <PaginationItem>
                          <PaginationPrevious
                            href="#"
                            text=""
                            className={cn(
                              "h-7 gap-0 px-1.5",
                              versionListPage <= 1 && "pointer-events-none opacity-50",
                            )}
                            onClick={(e) => {
                              e.preventDefault();
                              if (versionListPage > 1) setVersionListPage(versionListPage - 1);
                            }}
                          />
                        </PaginationItem>
                        {Array.from({ length: versionPageCount }, (_, i) => i + 1).map(
                          (pageNumber) => (
                            <PaginationItem key={pageNumber}>
                              <PaginationLink
                                href="#"
                                size="icon"
                                className="size-7 text-xs"
                                isActive={pageNumber === versionListPage}
                                onClick={(e) => {
                                  e.preventDefault();
                                  if (pageNumber !== versionListPage) {
                                    setVersionListPage(pageNumber);
                                  }
                                }}
                              >
                                {pageNumber}
                              </PaginationLink>
                            </PaginationItem>
                          ),
                        )}
                        <PaginationItem>
                          <PaginationNext
                            href="#"
                            text=""
                            className={cn(
                              "h-7 gap-0 px-1.5",
                              versionListPage >= versionPageCount &&
                                "pointer-events-none opacity-50",
                            )}
                            onClick={(e) => {
                              e.preventDefault();
                              if (versionListPage < versionPageCount) {
                                setVersionListPage(versionListPage + 1);
                              }
                            }}
                          />
                        </PaginationItem>
                      </PaginationContent>
                    </Pagination>
                  </div>
                ) : null}
              </nav>
            )}
          </CardContent>
        </Card>

        <FindingSeverityDonutCard
          counts={findingSeverityCounts}
          loading={loading}
        />
        </div>
      </div>

      <Dialog
        open={renameOpen}
        onOpenChange={(open) => {
          if (!open && !renamePending) setRenameOpen(false);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename scan</DialogTitle>
            <DialogDescription>
              Update how this scan is labeled in lists and the page header.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <Field>
              <FieldLabel htmlFor="scan-rename">Name</FieldLabel>
              <Input
                id="scan-rename"
                value={renameValue}
                disabled={renamePending}
                onChange={(e) => setRenameValue(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void confirmRenameScan();
                }}
              />
            </Field>
          </FieldGroup>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={renamePending}
              onClick={() => setRenameOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              disabled={renamePending}
              onClick={() => void confirmRenameScan()}
            >
              {renamePending ? "Saving…" : "Save"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={deleteVersion !== null}
        onOpenChange={(open) => !open && setDeleteVersion(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {deleteVersion ? scanVersionLabel(deleteVersion.scan_version) : "version"}?
            </AlertDialogTitle>
            <AlertDialogDescription>This version will be removed.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={versionDeletePending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={versionDeletePending}
              onClick={(e) => {
                e.preventDefault();
                void confirmDeleteVersion();
              }}
            >
              {versionDeletePending ? "Deleting…" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {routeProjectId && seriesImportParentId ? (
        <Dialog open={versionImportOpen} onOpenChange={setVersionImportOpen}>
          <DialogContent className="max-h-[min(90vh,40rem)] overflow-y-auto sm:max-w-lg">
            <DialogHeader>
              <DialogTitle>Import new version</DialogTitle>
              <DialogDescription>
                Same scan target (path or URL) as this series, and scanned time after the latest
                version. Otherwise import from the project list as a new v1 scan.
              </DialogDescription>
            </DialogHeader>
            <ImportCbomForm
              key={versionImportOpen ? "version-open" : "version-closed"}
              projectId={routeProjectId}
              newVersionOfScan={seriesImportParentId}
              seriesRootPolicyPack={detail?.series_root_policy_pack}
              fieldIdPrefix="scan-version-import"
              onImported={({ reportId, scanVersion, isDuplicate }) => {
                if (isDuplicate) return;
                navigate(scanDetailPath(routeProjectId, reportId), {
                  replace: scanVersion != null && scanVersion > 1,
                });
              }}
              onDone={() => setVersionImportOpen(false)}
            />
          </DialogContent>
        </Dialog>
      ) : null}
    </div>
  );
}