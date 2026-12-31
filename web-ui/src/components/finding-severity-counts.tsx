import {
  findingToneBadgeClass,
  findingToneBadgeStyle,
  severityBackgroundHex,
  severityForegroundHex,
} from "@/lib/finding-tone";
import { cn } from "cn";

const SEVERITY_ORDER = ["critical", "high", "medium", "low", "info", "note"];

function compactSegmentStyle(severity: string): React.CSSProperties {
  return {
    backgroundColor: severityBackgroundHex(severity),
    color: severityForegroundHex(severity),
  };
}

function severityTitle(severity: string, count: number): string {
  const label =
    severity === "—" ? "—" : severity.charAt(0).toUpperCase() + severity.slice(1);
  return `${label}: ${count}`;
}

function mergeLegacyNoneSeverity(counts: Record<string, number>): Record<string, number> {
  const merged = { ...counts };
  if (merged.none) {
    merged.info = (merged.info ?? 0) + merged.none;
    delete merged.none;
  }
  return merged;
}

export function rankSeverityCountKeys(counts: Record<string, number>): string[] {
  const merged = mergeLegacyNoneSeverity(counts);
  const ranked = SEVERITY_ORDER.filter((s) => (merged[s] ?? 0) > 0);
  for (const key of Object.keys(merged)) {
    if ((merged[key] ?? 0) > 0 && !ranked.includes(key)) ranked.push(key);
  }
  return ranked;
}

export function FindingSeverityCounts({
  counts,
  className,
  variant = "labeled",
}: {
  counts: Record<string, number>;
  className?: string;
  /** `compact`: one segmented badge, counts only (scan list). */
  variant?: "labeled" | "compact";
}) {
  const mergedCounts = mergeLegacyNoneSeverity(counts);
  const keys = rankSeverityCountKeys(mergedCounts);
  if (keys.length === 0) {
    return <span className="tabular-nums text-muted-foreground">0</span>;
  }

  if (variant === "compact") {
    return (
      <div className={cn("inline-flex justify-end", className)}>
        <div
          className="inline-flex overflow-hidden rounded-md border border-border text-sm font-medium tabular-nums"
          role="img"
          aria-label={keys.map((s) => severityTitle(s, mergedCounts[s]!)).join(", ")}
        >
          {keys.map((severity) => {
            const count = mergedCounts[severity]!;
            return (
              <span
                key={severity}
                className="flex min-h-7 min-w-[1.75rem] items-center justify-center px-2 py-1 text-center leading-none"
                style={compactSegmentStyle(severity)}
                title={severityTitle(severity, count)}
              >
                {count}
              </span>
            );
          })}
        </div>
      </div>
    );
  }

  return (
    <div className={cn("flex flex-wrap gap-1", className)}>
      {keys.map((severity) => {
        const count = counts[severity]!;
        const label =
          severity === "—" ? "—" : severity.charAt(0).toUpperCase() + severity.slice(1);
        return (
          <span
            key={severity}
            className={findingToneBadgeClass("severity", severity)}
            style={findingToneBadgeStyle("severity", severity)}
            title={severityTitle(severity, count)}
          >
            {label}
            <span className="ml-1 tabular-nums">{count}</span>
          </span>
        );
      })}
    </div>
  );
}