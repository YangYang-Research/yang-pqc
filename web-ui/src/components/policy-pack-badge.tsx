import { policyPackBadgeStyle, scanSeriesRootBadgeStyle } from "@/lib/policy-pack-tone";
import { cn } from "cn";

const TONE_BADGE_CLASS =
  "inline-flex h-5 max-w-[9rem] items-center justify-center truncate rounded-md px-1.5 text-[0.6875rem] font-medium leading-none";

export function ScanSeriesRootBadge({ className }: { className?: string }) {
  return (
    <span className={cn(TONE_BADGE_CLASS, className)} style={scanSeriesRootBadgeStyle()}>
      root
    </span>
  );
}

export function PolicyPackBadge({
  value,
  className,
}: {
  value: string;
  className?: string;
}) {
  const label = value.trim();
  if (!label) return null;
  return (
    <span
      className={cn(TONE_BADGE_CLASS, className)}
      style={policyPackBadgeStyle(label)}
      title={label}
    >
      {label}
    </span>
  );
}