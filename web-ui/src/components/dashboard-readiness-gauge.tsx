"use client";

import { Gauge } from "lucide-react";
import { Label, PolarAngleAxis, RadialBar, RadialBarChart } from "recharts";
import { type ChartConfig, ChartContainer } from "@/components/ui/chart";
import { cn } from "cn";

const GAUGE_CONFIG = {
  score: { label: "Score" },
  readiness: { label: "Readiness", color: "hsl(var(--primary))" },
} satisfies ChartConfig;

export function DashboardReadinessGauge({
  score,
  className,
}: {
  score: number | null | undefined;
  className?: string;
}) {
  const value =
    score != null && Number.isFinite(score)
      ? Math.max(0, Math.min(100, Math.round(score)))
      : null;

  return (
    <div className={cn("flex h-full min-h-0 w-full min-w-0 flex-col", className)}>
      <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col space-y-1 sm:space-y-2">
        <div className="flex items-center gap-1.5 text-muted-foreground">
          <Gauge className="size-3.5 shrink-0 sm:size-4" aria-hidden />
          <span className="truncate text-[10px] font-medium sm:text-xs lg:text-sm">
            Avg PQC readiness
          </span>
        </div>
      <div className="mx-auto w-full min-w-0 max-w-[10.5rem] flex-1">
        <ChartContainer
          config={GAUGE_CONFIG}
          className="aspect-[2/1] h-full min-h-[5.5rem] w-full"
        >
          <RadialBarChart
            data={[{ name: "readiness", score: value ?? 0, fill: "var(--color-readiness)" }]}
            startAngle={180}
            endAngle={0}
            innerRadius="76%"
            outerRadius="100%"
            cx="50%"
            cy="88%"
            barSize={8}
          >
            <PolarAngleAxis type="number" domain={[0, 100]} tick={false} axisLine={false} />
            <RadialBar
              dataKey="score"
              isAnimationActive={false}
              background={{ fill: "hsl(var(--muted))", opacity: 0.45 }}
              cornerRadius={6}
              fill="var(--color-readiness)"
            />
            <Label
              content={({ viewBox }) => {
                if (!viewBox || !("cx" in viewBox) || !("cy" in viewBox)) return null;
                const cx = viewBox.cx ?? 0;
                const cy = (viewBox.cy ?? 0) - 10;
                return (
                  <text x={cx} y={cy} textAnchor="middle">
                    <tspan
                      x={cx}
                      y={cy}
                      className="fill-foreground text-2xl font-semibold tabular-nums sm:text-3xl"
                    >
                      {value == null ? "—" : value}
                    </tspan>
                    {value != null ? (
                      <tspan
                        x={cx}
                        y={cy + 18}
                        className="fill-muted-foreground text-[10px] font-normal"
                      >
                        out of 100
                      </tspan>
                    ) : null}
                  </text>
                );
              }}
            />
          </RadialBarChart>
        </ChartContainer>
      </div>
      <div className="mx-auto flex w-full max-w-[10.5rem] justify-between px-0.5 text-[10px] text-muted-foreground tabular-nums">
        <span>0</span>
        <span>100</span>
      </div>
      </div>
    </div>
  );
}