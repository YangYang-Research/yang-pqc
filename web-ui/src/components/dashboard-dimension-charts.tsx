"use client";

import * as React from "react";
import { Atom, Layers, Scale } from "lucide-react";
import { Cell, Label, Pie, PieChart, Bar, BarChart, XAxis, YAxis } from "recharts";
import type { PortfolioDashboardSummary } from "@/lib/dashboard-stats";
import {
  COMPLIANCE_POSTURE_CHART_HEX,
  COMPLIANCE_POSTURE_LABEL,
  COMPLIANCE_POSTURE_ORDER,
  POST_QUANTUM_IMPACT_CHART_HEX,
  POST_QUANTUM_IMPACT_LABEL,
  POST_QUANTUM_IMPACT_ORDER,
  SOURCE_SCOPE_CHART_HEX,
  SOURCE_SCOPE_LABEL,
  SOURCE_SCOPE_ORDER,
} from "@/lib/dimension-display";
import {
  ChartContainer,
  ChartLegend,
  ChartLegendContent,
  ChartTooltip,
  ChartTooltipContent,
  type ChartConfig,
} from "@/components/ui/chart";

function DimensionPanel({
  title,
  icon: Icon,
  total,
  children,
}: {
  title: string;
  icon: React.ComponentType<{ className?: string }>;
  total: number;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-1 flex-col gap-3">
      <div className="flex items-start gap-2.5">
        <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <div>
          <h2 className="text-sm font-medium sm:text-base">{title}</h2>
        </div>
      </div>
      {total === 0 ? (
        <p className="flex h-[220px] items-center justify-center text-sm text-muted-foreground">
          No findings yet.
        </p>
      ) : (
        children
      )}
    </div>
  );
}

const pqConfig = Object.fromEntries(
  POST_QUANTUM_IMPACT_ORDER.map((k) => [
    k,
    { label: POST_QUANTUM_IMPACT_LABEL[k], color: POST_QUANTUM_IMPACT_CHART_HEX[k] },
  ]),
) satisfies ChartConfig;

const scopeConfig = Object.fromEntries(
  SOURCE_SCOPE_ORDER.map((k) => [
    k,
    { label: SOURCE_SCOPE_LABEL[k], color: SOURCE_SCOPE_CHART_HEX[k] },
  ]),
) satisfies ChartConfig;

export function DashboardDimensionCharts({
  summary,
  loading,
}: {
  summary: PortfolioDashboardSummary | null;
  loading: boolean;
}) {
  if (loading || !summary) {
    return (
      <div className="grid gap-4 lg:grid-cols-3">
        {[1, 2, 3].map((i) => (
          <div key={i} className="min-h-[280px] animate-pulse rounded-md bg-muted/30" />
        ))}
      </div>
    );
  }

  const pqTotal = POST_QUANTUM_IMPACT_ORDER.reduce(
    (n, k) => n + (summary.by_post_quantum_impact[k] ?? 0),
    0,
  );
  const pqPie = POST_QUANTUM_IMPACT_ORDER.map((key) => ({
    key,
    count: summary.by_post_quantum_impact[key] ?? 0,
    fill: POST_QUANTUM_IMPACT_CHART_HEX[key],
  })).filter((r) => r.count > 0);

  const scopeTotal = SOURCE_SCOPE_ORDER.reduce(
    (n, k) => n + (summary.by_source_scope[k] ?? 0),
    0,
  );
  const scopePie = SOURCE_SCOPE_ORDER.map((key) => ({
    key,
    count: summary.by_source_scope[key] ?? 0,
    fill: SOURCE_SCOPE_CHART_HEX[key],
  })).filter((r) => r.count > 0);

  const postureTotal = COMPLIANCE_POSTURE_ORDER.reduce(
    (n, k) => n + (summary.by_compliance_posture[k] ?? 0),
    0,
  );
  const postureStack = Object.fromEntries(
    COMPLIANCE_POSTURE_ORDER.map((k) => [k, summary.by_compliance_posture[k] ?? 0]),
  );

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      <DimensionPanel title="Post-quantum impact" icon={Atom} total={pqTotal}>
        <ChartContainer config={{ count: { label: "Findings" }, ...pqConfig }} className="h-[240px] w-full">
          <PieChart>
            <ChartTooltip content={<ChartTooltipContent hideLabel nameKey="key" />} />
            <Pie
              data={pqPie}
              dataKey="count"
              nameKey="key"
              startAngle={180}
              endAngle={0}
              innerRadius="52%"
              outerRadius="88%"
              cy="72%"
            >
              {pqPie.map((row) => (
                <Cell key={row.key} fill={row.fill} />
              ))}
              <Label
                content={({ viewBox }) => {
                  if (!viewBox || !("cx" in viewBox) || !("cy" in viewBox)) return null;
                  const cx = viewBox.cx ?? 0;
                  const cy = (viewBox.cy ?? 0) + 8;
                  return (
                    <text x={cx} y={cy} textAnchor="middle">
                      <tspan x={cx} y={cy - 6} className="fill-foreground text-lg font-semibold tabular-nums">
                        {pqTotal.toLocaleString()}
                      </tspan>
                      <tspan x={cx} y={cy + 12} className="fill-muted-foreground text-[10px]">
                        by impact
                      </tspan>
                    </text>
                  );
                }}
              />
            </Pie>
            <ChartLegend content={<ChartLegendContent nameKey="key" />} />
          </PieChart>
        </ChartContainer>
      </DimensionPanel>

      <DimensionPanel title="Source scope" icon={Layers} total={scopeTotal}>
        <ChartContainer
          config={{ count: { label: "Findings" }, ...scopeConfig }}
          className="h-[240px] w-full"
        >
          <PieChart>
            <ChartTooltip content={<ChartTooltipContent hideLabel nameKey="key" />} />
            <Pie data={scopePie} dataKey="count" nameKey="key" innerRadius="58%" outerRadius="82%">
              {scopePie.map((row) => (
                <Cell key={row.key} fill={row.fill} />
              ))}
              <Label
                content={({ viewBox }) => {
                  if (!viewBox || !("cx" in viewBox) || !("cy" in viewBox)) return null;
                  const cx = viewBox.cx ?? 0;
                  const cy = viewBox.cy ?? 0;
                  return (
                    <text x={cx} y={cy} textAnchor="middle">
                      <tspan x={cx} y={cy - 4} className="fill-foreground text-xl font-semibold tabular-nums">
                        {scopeTotal.toLocaleString()}
                      </tspan>
                      <tspan x={cx} y={cy + 14} className="fill-muted-foreground text-[10px]">
                        findings
                      </tspan>
                    </text>
                  );
                }}
              />
            </Pie>
            <ChartLegend content={<ChartLegendContent nameKey="key" />} />
          </PieChart>
        </ChartContainer>
      </DimensionPanel>

      <DimensionPanel title="Compliance posture" icon={Scale} total={postureTotal}>
        <ChartContainer
          config={Object.fromEntries(
            COMPLIANCE_POSTURE_ORDER.map((k) => [
              k,
              { label: COMPLIANCE_POSTURE_LABEL[k], color: COMPLIANCE_POSTURE_CHART_HEX[k] },
            ]),
          )}
          className="h-[52px] w-full"
        >
          <BarChart layout="vertical" data={[{ segment: "portfolio", ...postureStack }]} margin={{ left: 0, right: 0 }}>
            <XAxis type="number" hide />
            <YAxis type="category" dataKey="segment" hide />
            {COMPLIANCE_POSTURE_ORDER.map((key) => (
              <Bar key={key} dataKey={key} stackId="a" fill={COMPLIANCE_POSTURE_CHART_HEX[key]} radius={0} />
            ))}
          </BarChart>
        </ChartContainer>
        <dl className="mt-3 space-y-1.5 text-xs">
          {COMPLIANCE_POSTURE_ORDER.map((key) => {
            const count = summary.by_compliance_posture[key] ?? 0;
            const pct = postureTotal > 0 ? Math.round((count / postureTotal) * 100) : 0;
            return (
              <div key={key} className="flex items-center justify-between gap-2">
                <dt className="flex items-center gap-2 text-muted-foreground">
                  <span
                    className="size-2 rounded-full"
                    style={{ backgroundColor: COMPLIANCE_POSTURE_CHART_HEX[key] }}
                  />
                  {COMPLIANCE_POSTURE_LABEL[key]}
                </dt>
                <dd className="tabular-nums">
                  {count.toLocaleString()} ({pct}%)
                </dd>
              </div>
            );
          })}
        </dl>
      </DimensionPanel>
    </div>
  );
}