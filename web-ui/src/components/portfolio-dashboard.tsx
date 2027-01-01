"use client";

import {
  AlertTriangle,
  BarChart3,
  CircleDot,
  CircleHelp,
  FileText,
  Layers,
  ScanSearch,
  ShieldAlert,
  ShieldCheck,
  Zap,
} from "lucide-react";
import * as React from "react";
import { Link } from "react-router-dom";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { cn } from "cn";
import { api, type PortfolioDashboardSummary } from "@/lib/api";
import {
  findingToneBadgeClass,
  findingToneBadgeStyle,
  priorityChartFillHex,
} from "@/lib/finding-tone";
import { formatDateTime } from "@/lib/format-datetime";
import { scanVersionLabel } from "@/lib/scan-version";
import { findingStatusLabel } from "@/lib/finding-status";
import { pqcLabelDisplay } from "@/lib/pqc-label";
import { PRIORITY_FILTER_ORDER } from "@/lib/priority";
import { scanDetailPath } from "@/lib/project-paths";
import { PolicyPackBadge } from "@/components/policy-pack-badge";
import { PaginatedTableFooter } from "@/components/paginated-table-footer";
import { QuantumReadinessBar } from "@/components/quantum-readiness-bar";
import { DashboardDimensionCharts } from "@/components/dashboard-dimension-charts";
import { DashboardReadinessGauge } from "@/components/dashboard-readiness-gauge";
import { TableListToolbar } from "@/components/table-list-toolbar";

const RECENT_SCANS_PAGE_SIZE = 10;
import { type ChartConfig, ChartContainer } from "@/components/ui/chart";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";

const numberFormatter = new Intl.NumberFormat("en-US", { maximumFractionDigits: 0 });
const numericMonoClass = "font-mono tabular-nums";

const priorityChartConfig = {
  count: { label: "Findings" },
  ...Object.fromEntries(
    PRIORITY_FILTER_ORDER.map((p) => [p, { label: p, color: priorityChartFillHex(p) }]),
  ),
} satisfies ChartConfig;

const SEVERITY_BAR_ORDER = ["critical", "high", "medium", "low", "info"] as const;

function severityLabel(key: (typeof SEVERITY_BAR_ORDER)[number]): string {
  return key.charAt(0).toUpperCase() + key.slice(1);
}

function PriorityCountBadges({
  by,
  className,
}: {
  by: PortfolioDashboardSummary["by_priority"];
  className?: string;
}) {
  const entries = PRIORITY_FILTER_ORDER.filter((p) => (by[p] ?? 0) > 0);
  if (entries.length === 0) {
    return <span className="text-muted-foreground tabular-nums">0</span>;
  }
  return (
    <div className={cn("flex flex-wrap justify-end gap-1", className)}>
      {entries.map((p) => (
        <span key={p} className={findingToneBadgeClass("priority", p)}>
          {p} {numberFormatter.format(by[p])}
        </span>
      ))}
    </div>
  );
}

function StatCard({
  title,
  value,
  display,
  icon: Icon,
  loading,
}: {
  title: string;
  value?: number;
  /** Overrides formatted `value` (e.g. `12 / 5`). */
  display?: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  loading: boolean;
}) {
  return (
    <div className="flex items-start">
      <div className="flex-1 space-y-1 sm:space-y-2">
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Icon className="size-3.5 sm:size-4" aria-hidden="true" />
          <span className="truncate text-[10px] font-medium sm:text-xs lg:text-sm">{title}</span>
        </div>
        <p
          className={cn(
            "text-xl font-semibold tracking-tight sm:text-2xl lg:text-[28px]",
            numericMonoClass,
          )}
        >
          {loading ? "—" : (display ?? numberFormatter.format(value ?? 0))}
        </p>
      </div>
    </div>
  );
}

function PortfolioPriorityChart({
  summary,
  loading,
}: {
  summary: PortfolioDashboardSummary | null;
  loading: boolean;
}) {
  const data = React.useMemo(
    () =>
      PRIORITY_FILTER_ORDER.map((p) => ({
        priority: p,
        count: summary?.by_priority[p] ?? 0,
        fill: priorityChartFillHex(p),
      })),
    [summary],
  );

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3">
      <div className="flex items-start gap-2.5">
        <BarChart3 className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div>
          <h2 className="text-sm font-medium sm:text-base">Findings by priority</h2>
          <p className="text-[10px] text-muted-foreground sm:text-xs">
            Distribution of unique findings by workflow priority from P1 to P5.
          </p>
        </div>
      </div>
      <div className="h-[220px] w-full min-w-0 sm:h-[260px]">
          {loading ? (
            <Skeleton className="h-full w-full" />
          ) : (
            <ChartContainer config={priorityChartConfig} className="h-full w-full">
              <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                <CartesianGrid vertical={false} strokeDasharray="4 4" />
                <XAxis dataKey="priority" axisLine={false} tickLine={false} tick={{ fontSize: 11 }} />
                <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 10 }} width={36} />
                <Tooltip
                  cursor={{ fillOpacity: 0.06 }}
                  content={({ active, payload, label }) => {
                    if (!active || !payload?.length) return null;
                    return (
                      <div className="rounded-lg border bg-popover px-3 py-2 text-xs shadow-lg">
                        <p className="font-medium">{label}</p>
                        <p className="tabular-nums">{numberFormatter.format(Number(payload[0]?.value ?? 0))}</p>
                      </div>
                    );
                  }}
                />
                <Bar dataKey="count" radius={[4, 4, 0, 0]}>
                  {data.map((row) => (
                    <Cell key={row.priority} fill={row.fill} />
                  ))}
                </Bar>
              </BarChart>
            </ChartContainer>
          )}
      </div>
    </div>
  );
}

function PortfolioSeverityBreakdown({
  summary,
  loading,
}: {
  summary: PortfolioDashboardSummary | null;
  loading: boolean;
}) {
  const total = summary?.total_findings ?? 0;

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3">
      <div className="flex items-start gap-2.5">
        <BarChart3 className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div>
          <h2 className="text-sm font-medium sm:text-base">Findings by severity</h2>
          <p className="text-[10px] text-muted-foreground sm:text-xs">
            Distribution of unique findings by severity band across the portfolio.
          </p>
        </div>
      </div>
      {loading ? (
        <Skeleton className="h-32 w-full" />
      ) : (
        <dl className="flex flex-col">
          {SEVERITY_BAR_ORDER.map((key) => (
            <div
              key={key}
              className={cn(
                "flex items-center justify-between gap-4 border-b py-2",
                key === "info" ? "border-border" : "border-border/60",
              )}
            >
              <dt>
                <span
                  className={findingToneBadgeClass("severity", key)}
                  style={findingToneBadgeStyle("severity", key)}
                >
                  {severityLabel(key)}
                </span>
              </dt>
              <dd className={cn("text-sm font-semibold tabular-nums", numericMonoClass)}>
                {numberFormatter.format(summary?.by_severity[key] ?? 0)}
              </dd>
            </div>
          ))}
          <div className="flex items-center justify-between gap-4 pt-2">
            <dt className="text-sm font-medium text-foreground">Total</dt>
            <dd className={cn("text-sm font-semibold tabular-nums", numericMonoClass)}>
              {numberFormatter.format(total)}
            </dd>
          </div>
        </dl>
      )}
    </div>
  );
}

function PortfolioScansByPolicy({
  summary,
  loading,
}: {
  summary: PortfolioDashboardSummary | null;
  loading: boolean;
}) {
  const rows = summary?.scans_by_policy ?? [];

  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3">
      <div className="flex items-start gap-2.5">
        <Layers className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <div>
          <h2 className="text-sm font-medium sm:text-base">Scans by policy</h2>
          <p className="text-[10px] text-muted-foreground sm:text-xs">
            Scan activity across policy packs.
          </p>
        </div>
      </div>
      {loading ? (
        <Skeleton className="h-32 w-full" />
      ) : rows.length === 0 ? (
        <p className="text-sm text-muted-foreground">No scans yet.</p>
      ) : (
        <dl className="flex flex-col">
          {rows.map((row, index) => (
            <div
              key={row.policy_pack}
              className={cn(
                "flex items-center justify-between gap-2 border-b py-2",
                index === rows.length - 1 ? "border-border" : "border-border/60",
              )}
            >
              <dt className="min-w-0">
                <PolicyPackBadge value={row.policy_pack} className="max-w-full" />
              </dt>
              <dd className={cn("shrink-0 text-sm font-semibold tabular-nums", numericMonoClass)}>
                {numberFormatter.format(row.count)}
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}

function PortfolioRecentScansTable({
  scans,
  loading,
}: {
  scans: PortfolioDashboardSummary["recent_scans"];
  loading: boolean;
}) {
  const [query, setQuery] = React.useState("");
  const [page, setPage] = React.useState(1);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return scans;
    return scans.filter((s) => {
      const label = (s.display_name ?? s.id).toLowerCase();
      const version = scanVersionLabel(s.scan_version ?? 1).toLowerCase();
      return (
        s.project_name.toLowerCase().includes(q) ||
        label.includes(q) ||
        s.id.toLowerCase().includes(q) ||
        version.includes(q) ||
        s.scanned_at.toLowerCase().includes(q)
      );
    });
  }, [scans, query]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / RECENT_SCANS_PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const pageItems = filtered.slice(
    (safePage - 1) * RECENT_SCANS_PAGE_SIZE,
    safePage * RECENT_SCANS_PAGE_SIZE,
  );
  const rangeStart = filtered.length === 0 ? 0 : (safePage - 1) * RECENT_SCANS_PAGE_SIZE + 1;
  const rangeEnd = Math.min(safePage * RECENT_SCANS_PAGE_SIZE, filtered.length);

  React.useEffect(() => {
    setPage(1);
  }, [query, scans]);

  React.useEffect(() => {
    if (page > pageCount) setPage(pageCount);
  }, [page, pageCount]);

  return (
    <div className="flex flex-col gap-3">
      <div>
        <h2 className="text-sm font-medium sm:text-base">Recent scans</h2>
        <p className="text-[10px] text-muted-foreground sm:text-xs">
          Latest scan activity across projects.
        </p>
      </div>
      {!loading && scans.length > 0 ? (
        <TableListToolbar
          searchPlaceholder="Project, scan name…"
          query={query}
          onQueryChange={setQuery}
          searchAriaLabel="Search recent scans"
        />
      ) : null}
      <div className="overflow-x-auto rounded-md border">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Project</TableHead>
              <TableHead>Scan</TableHead>
              <TableHead>Version</TableHead>
              <TableHead>Quantum readiness</TableHead>
              <TableHead className="text-right">Findings</TableHead>
              <TableHead className="text-right">Priority mix</TableHead>
              <TableHead className="text-right">Scanned</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {loading ? (
              <TableRow>
                <TableCell colSpan={7}>
                  <Skeleton className="h-10 w-full" />
                </TableCell>
              </TableRow>
            ) : scans.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-muted-foreground">
                  No scans yet.
                </TableCell>
              </TableRow>
            ) : filtered.length === 0 ? (
              <TableRow>
                <TableCell colSpan={7} className="text-muted-foreground">
                  No scans match your search.
                </TableCell>
              </TableRow>
            ) : (
              pageItems.map((s) => (
                <TableRow key={s.id}>
                  <TableCell className="text-sm">{s.project_name}</TableCell>
                  <TableCell className="max-w-[200px] truncate font-medium">
                    <Link
                      className="hover:underline"
                      to={scanDetailPath(s.project_id, s.id)}
                      title={s.display_name ?? s.id}
                    >
                      {s.display_name?.trim() || s.id.slice(0, 8)}
                    </Link>
                  </TableCell>
                  <TableCell className="text-muted-foreground tabular-nums">
                    {scanVersionLabel(s.scan_version ?? 1)}
                  </TableCell>
                  <TableCell className="align-middle">
                    <QuantumReadinessBar score={s.quantum_readiness_score} />
                  </TableCell>
                  <TableCell className="text-right tabular-nums">{s.findings_count}</TableCell>
                  <TableCell>
                    <PriorityCountBadges by={s.by_priority} />
                  </TableCell>
                  <TableCell className="text-right text-xs text-muted-foreground whitespace-nowrap">
                    {formatDateTime(s.scanned_at)}
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
      {!loading && filtered.length > 0 ? (
        <PaginatedTableFooter
          rangeStart={rangeStart}
          rangeEnd={rangeEnd}
          total={filtered.length}
          page={safePage}
          pageCount={pageCount}
          onPageChange={setPage}
        />
      ) : null}
    </div>
  );
}

export function PortfolioDashboard() {
  const [summary, setSummary] = React.useState<PortfolioDashboardSummary | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    api<{ summary: PortfolioDashboardSummary }>("/api/dashboard/summary")
      .then((data) => {
        if (!cancelled) setSummary(data.summary);
      })
      .catch(() => {
        if (!cancelled) setSummary(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const loadingState = loading && summary === null;

  return (
    <main
      id="dashboard-main"
      tabIndex={-1}
      className="w-full flex-1 space-y-4 overflow-auto p-3 sm:space-y-6 sm:p-4 md:p-6"
    >
      <div className="grid grid-cols-2 grid-rows-[auto_auto] gap-x-4 gap-y-5 sm:gap-x-6 lg:grid-cols-3 xl:grid-cols-[repeat(5,minmax(0,1fr))_minmax(9rem,11rem)] xl:grid-rows-2">
        <StatCard title="Projects" value={summary?.project_count ?? 0} icon={Layers} loading={loadingState} />
        <StatCard
          title="Scanned projects"
          display={`${numberFormatter.format(summary?.scanned_project_count ?? 0)} / ${numberFormatter.format(summary?.project_count ?? 0)}`}
          icon={BarChart3}
          loading={loadingState}
        />
        <StatCard
          title="Total findings"
          value={summary?.total_findings ?? 0}
          icon={FileText}
          loading={loadingState}
        />
        <StatCard
          title="Risk (P1–P4)"
          value={summary?.risk_findings ?? 0}
          icon={Zap}
          loading={loadingState}
        />
        <StatCard
          title={findingStatusLabel("open")}
          value={summary?.by_finding_status.open ?? 0}
          icon={CircleDot}
          loading={loadingState}
        />
        <StatCard
          title={pqcLabelDisplay("pqc_ready")}
          value={summary?.by_pqc_label.pqc_ready ?? 0}
          icon={ShieldCheck}
          loading={loadingState}
        />
        <StatCard
          title={pqcLabelDisplay("vulnerable")}
          value={summary?.by_pqc_label.vulnerable ?? 0}
          icon={ShieldAlert}
          loading={loadingState}
        />
        <StatCard
          title={pqcLabelDisplay("unresolved")}
          value={summary?.by_pqc_label.unresolved ?? 0}
          icon={ScanSearch}
          loading={loadingState}
        />
        <StatCard
          title={pqcLabelDisplay("review")}
          value={summary?.by_pqc_label.review ?? 0}
          icon={AlertTriangle}
          loading={loadingState}
        />
        <StatCard
          title={pqcLabelDisplay("inconclusive")}
          value={summary?.by_pqc_label.inconclusive ?? 0}
          icon={CircleHelp}
          loading={loadingState}
        />
        <div className="col-span-2 flex min-h-[8.5rem] flex-col justify-center px-1 sm:px-2 lg:col-span-1 lg:col-start-6 lg:row-span-2 lg:row-start-1">
          {loadingState ? (
            <span className="text-sm text-muted-foreground">—</span>
          ) : (
            <DashboardReadinessGauge score={summary?.quantum_readiness_score} className="h-full" />
          )}
        </div>
      </div>

      <div className="flex flex-col gap-4 sm:gap-6 xl:flex-row xl:items-stretch">
        <PortfolioPriorityChart summary={summary} loading={loadingState} />
        <PortfolioSeverityBreakdown summary={summary} loading={loadingState} />
        <PortfolioScansByPolicy summary={summary} loading={loadingState} />
      </div>

      <DashboardDimensionCharts summary={summary} loading={loadingState} />

      <PortfolioRecentScansTable scans={summary?.recent_scans ?? []} loading={loadingState} />
    </main>
  );
}