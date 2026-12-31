import { useMemo } from "react";
import { Cell, Pie, PieChart, Tooltip } from "recharts";
import { rankSeverityCountKeys } from "@/components/finding-severity-counts";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { severityBorderHex } from "@/lib/finding-tone";
import { cn } from "cn";

const CHART_SIZE = 152;

function mergeLegacyNoneSeverity(counts: Record<string, number>): Record<string, number> {
  const merged = { ...counts };
  if (merged.none) {
    merged.info = (merged.info ?? 0) + merged.none;
    delete merged.none;
  }
  return merged;
}

function severityLabel(severity: string): string {
  if (severity === "—") return "—";
  return severity.charAt(0).toUpperCase() + severity.slice(1);
}

export function FindingSeverityDonutCard({
  counts,
  loading,
  className,
}: {
  counts: Record<string, number>;
  loading?: boolean;
  className?: string;
}) {
  const merged = useMemo(() => mergeLegacyNoneSeverity(counts), [counts]);
  const keys = useMemo(() => rankSeverityCountKeys(counts), [counts]);

  const { data, total } = useMemo(() => {
    const rows = keys.map((key) => {
      const fill = severityBorderHex(key);
      return {
        severity: key,
        count: merged[key] ?? 0,
        fill,
        label: severityLabel(key),
      };
    });
    const sum = rows.reduce((acc, row) => acc + row.count, 0);
    return { data: rows, total: sum };
  }, [keys, merged]);

  return (
    <Card className={cn("min-w-0", className)}>
      <CardHeader className="border-b">
        <CardTitle>Findings by severity</CardTitle>
        <CardDescription className="text-xs leading-snug">
          Overview of detected security risks.
        </CardDescription>
      </CardHeader>
      <CardContent className="pt-4">
        {loading ? (
          <Skeleton className="mx-auto aspect-square max-h-44 w-full" />
        ) : total === 0 ? (
          <div className="flex flex-col items-center gap-2 py-4 text-center text-sm text-muted-foreground">
            <div className="size-28 rounded-full border-8 border-muted" aria-hidden />
            <span className="tabular-nums">0 findings</span>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <div
              className="relative mx-auto shrink-0"
              style={{ width: CHART_SIZE, height: CHART_SIZE }}
            >
              <PieChart width={CHART_SIZE} height={CHART_SIZE} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
                <Tooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const row = payload[0]?.payload as (typeof data)[number] | undefined;
                    if (!row) return null;
                    return (
                      <div className="rounded-md border bg-popover px-2 py-1 text-xs shadow-md">
                        <span className="font-medium tabular-nums">
                          {row.label}: {row.count}
                        </span>
                      </div>
                    );
                  }}
                />
                <Pie
                  data={data}
                  dataKey="count"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius={CHART_SIZE * 0.34}
                  outerRadius={CHART_SIZE * 0.44}
                  paddingAngle={data.length > 1 ? 2 : 0}
                  isAnimationActive={false}
                >
                  {data.map((row) => (
                    <Cell key={row.severity} fill={row.fill} stroke={row.fill} strokeWidth={1} />
                  ))}
                </Pie>
              </PieChart>
              <div
                className="pointer-events-none absolute inset-0 grid place-items-center"
                aria-hidden
              >
                <div className="text-center leading-tight">
                  <span className="block text-xl font-semibold tabular-nums">{total}</span>
                  <span className="block text-[10px] text-muted-foreground">findings</span>
                </div>
              </div>
            </div>
            <ul className="flex w-full flex-wrap justify-center gap-x-3 gap-y-1 text-xs">
              {data.map((row) => (
                <li key={row.severity} className="flex items-center gap-1.5">
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: row.fill }}
                    aria-hidden
                  />
                  <span className="text-muted-foreground">{row.label}</span>
                  <span className="font-medium tabular-nums">{row.count}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </CardContent>
    </Card>
  );
}