import { useMemo } from "react";
import {
  computeQuantumReadinessBreakdown,
  type PqcLabel,
} from "@/lib/quantum-readiness-breakdown";
import type { ScanFindingRow } from "@/lib/scan-finding";
import { cn } from "cn";

const SEGMENT_CLASS: Record<PqcLabel, string> = {
  vulnerable: "bg-red-500",
  unresolved: "bg-orange-500",
  review: "bg-amber-400",
  inconclusive: "bg-slate-400",
  pqc_ready: "bg-emerald-500",
};

const LABEL_TEXT: Record<PqcLabel, string> = {
  vulnerable: "Vulnerable",
  unresolved: "Unresolved",
  review: "Review",
  inconclusive: "Inconclusive",
  pqc_ready: "PQC ready",
};

export function QuantumReadinessBreakdownBar({
  findings,
  scoreFromReport,
  className,
}: {
  findings: ScanFindingRow[];
  scoreFromReport?: number | null;
  className?: string;
}) {
  const breakdown = useMemo(
    () => computeQuantumReadinessBreakdown(findings),
    [findings],
  );
  const score =
    scoreFromReport != null && Number.isFinite(scoreFromReport)
      ? Math.max(0, Math.min(100, Math.round(scoreFromReport)))
      : breakdown.score;

  if (findings.length === 0 && scoreFromReport == null) return null;

  const displaySegments = breakdown.segments.map((seg) =>
    seg.label === "pqc_ready" ? { ...seg, widthPercent: score } : seg,
  );

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-sm font-medium">Quantum readiness</span>
        <span className="text-sm font-semibold tabular-nums">{score}/100</span>
      </div>
      <div
        className="flex h-2.5 w-full overflow-hidden rounded-full bg-muted"
        role="img"
        aria-label={`Quantum readiness ${score} out of 100`}
      >
        {displaySegments.map((seg) =>
          seg.widthPercent > 0 ? (
            <span
              key={seg.label}
              className={cn("h-full shrink-0", SEGMENT_CLASS[seg.label])}
              style={{ width: `${seg.widthPercent}%` }}
              title={segmentTitle(seg.label, seg.count)}
            />
          ) : null,
        )}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
        {displaySegments.map((seg) => (
          <span key={seg.label} className="inline-flex items-center gap-1.5 tabular-nums">
            <span className={cn("size-2 rounded-sm", SEGMENT_CLASS[seg.label])} />
            {LABEL_TEXT[seg.label]}
          </span>
        ))}
      </div>
    </div>
  );
}

function segmentTitle(label: PqcLabel, count: number): string {
  return `${LABEL_TEXT[label]}: ${count} finding(s)`;
}