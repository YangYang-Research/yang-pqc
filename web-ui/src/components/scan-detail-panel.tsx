import { useCallback, useEffect, useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { api, type ProjectRow } from "@/lib/api";
import { FindingDetailPanel } from "@/components/finding-detail-panel";
import { IssueListPanel, type IssueListPanelItem } from "@/components/issue-list-panel";
import {
  formatFindingJsonList,
  locationLabelFromJson,
} from "@/lib/finding-display";
import { normalizeFindingStatus, type FindingWorkflowStatusValue } from "@/lib/finding-status";
import type { FindingWorkflowPatch } from "@/lib/finding-workflow";
import type { IssueListBulkAction } from "@/lib/issue-bulk-action";
import { formatDateTime } from "@/lib/format-datetime";
import { projectDetailPath, scanRouteFromPathname } from "@/lib/project-paths";
import type { ScanFindingRow } from "@/lib/scan-finding";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Sheet, SheetContent } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";

type ReportDetail = {
  report: {
    id: string;
    project_id: string;
    display_name: string;
    scanned_at: string;
    policy_pack: string;
    findings_count: number;
    scan_root: string;
    tool_name: string;
    tool_version: string;
    import_source: string;
  };
  findings: ScanFindingRow[];
};

export function ScanDetailPanel({ projects }: { projects: ProjectRow[] }) {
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
    async (findingId: string, body: FindingWorkflowPatch | { status: FindingWorkflowStatusValue }) => {
      if (!routeScanId) return;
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
      } catch (e) {
        toast.error(e instanceof Error ? e.message : String(e));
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
      await patchFinding(findingId, patch);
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
      priority: f.priority || "—",
      severity: f.severity || "—",
      location: locationLabelFromJson(f.location_json),
      algorithm: f.algorithm?.trim() || "—",
      violation: formatFindingJsonList(f.policy_violations_json),
      recommend: formatFindingJsonList(f.recommended_json),
      status: f.status || "—",
    }));
  }, [detail]);

  const priorities = useMemo(() => {
    const set = new Set(detail?.findings.map((f) => f.priority).filter(Boolean) ?? []);
    return ["all", ...[...set].sort()];
  }, [detail]);

  const severities = useMemo(() => {
    const order = ["critical", "high", "medium", "low", "info"];
    const present = new Set(
      detail?.findings.map((f) => f.severity?.trim().toLowerCase()).filter(Boolean) ?? [],
    );
    const ranked = order.filter((s) => present.has(s));
    for (const s of present) {
      if (!ranked.includes(s)) ranked.push(s);
    }
    return ["all", ...ranked];
  }, [detail]);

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

  return (
    <div className="flex flex-col gap-4">
      <Card>
        <CardHeader className="flex flex-col gap-2">
          <Button variant="ghost" size="sm" className="w-fit px-0" asChild>
            <Link to={backHref}>
              <ArrowLeft data-icon="inline-start" />
              {project?.name ?? "Project"}
            </Link>
          </Button>
          {loading ? (
            <Skeleton className="h-8 w-64" />
          ) : (
            <>
              <CardTitle>{detail?.report.display_name ?? "Scan"}</CardTitle>
              <CardDescription className="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:gap-x-4">
                <span title={detail?.report.scanned_at}>
                  Scanned {formatDateTime(detail?.report.scanned_at)}
                </span>
                <span>Policy {detail?.report.policy_pack ?? "—"}</span>
                <span>{detail?.report.findings_count ?? 0} findings</span>
                <span>Source {detail?.report.import_source ?? "—"}</span>
                <span className="truncate">Root {detail?.report.scan_root ?? "—"}</span>
              </CardDescription>
            </>
          )}
        </CardHeader>
        {detail ? (
          <CardContent className="text-sm text-muted-foreground">
            {detail.report.tool_name} {detail.report.tool_version}
          </CardContent>
        ) : null}
      </Card>

      {loading ? (
        <Skeleton className="h-96 w-full" />
      ) : detail ? (
        <>
          <IssueListPanel
            title="Findings"
            items={findingItems}
            searchPlaceholder="Search findings…"
            filterOptions={priorities.map((p) => ({
              value: p,
              label: p === "all" ? "All" : p,
            }))}
            severityFilterOptions={severities.map((s) => ({
              value: s,
              label: s === "all" ? "All" : s.charAt(0).toUpperCase() + s.slice(1),
            }))}
            onStatusChange={handleFindingStatusChange}
            statusChangeDisabled={statusSaving}
            onBulkAction={handleBulkAction}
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
                  statusDisabled={statusSaving}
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
  );
}