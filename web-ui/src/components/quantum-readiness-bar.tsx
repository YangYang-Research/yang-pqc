import { cn } from "cn";

function barTone(score: number): string {
  if (score >= 80) return "bg-emerald-500";
  if (score >= 50) return "bg-amber-500";
  return "bg-red-500";
}

export function QuantumReadinessBar({
  score,
  className,
  size = "sm",
  hideScore = false,
}: {
  score: number | null | undefined;
  className?: string;
  /** `lg` = full-width dashboard row with taller track. */
  size?: "sm" | "lg";
  hideScore?: boolean;
}) {
  const trackClass = size === "lg" ? "h-3" : "h-2";
  const scoreLabelClass =
    size === "lg" ? "text-sm font-semibold tabular-nums" : "text-xs font-medium tabular-nums";
  const clamped =
    score != null && Number.isFinite(score)
      ? Math.max(0, Math.min(100, Math.round(score)))
      : null;

  return (
    <div
      className={cn(
        "flex items-center gap-2",
        size === "lg" ? "w-full min-w-0" : "min-w-[7rem]",
        className,
      )}
      title={
        clamped != null ? `Quantum readiness ${clamped}/100` : "Quantum readiness not available"
      }
    >
      <div
        className={cn(trackClass, "min-w-0 flex-1 overflow-hidden rounded-full bg-muted")}
        role="progressbar"
        aria-valuenow={clamped ?? undefined}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={
          clamped != null
            ? `Quantum readiness ${clamped} out of 100`
            : "Quantum readiness unavailable"
        }
      >
        {clamped != null ? (
          <div
            className={cn("h-full rounded-full transition-[width]", barTone(clamped))}
            style={{ width: `${clamped}%` }}
          />
        ) : null}
      </div>
      {hideScore ? null : (
        <span
          className={cn(
            "shrink-0 text-right text-foreground",
            scoreLabelClass,
            size === "lg" ? "min-w-[3.25rem]" : "w-7",
          )}
        >
          {clamped != null ? (size === "lg" ? `${clamped}/100` : clamped) : "—"}
        </span>
      )}
    </div>
  );
}