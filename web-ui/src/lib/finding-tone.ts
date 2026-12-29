import { cn } from "cn";

const PRIORITY_TONE: Record<string, string> = {
  P1: "border-red-500/20 bg-red-500/15 text-red-600 dark:text-red-400",
  P2: "border-amber-500/20 bg-amber-500/15 text-amber-600 dark:text-amber-400",
  P3: "border-slate-500/20 bg-slate-500/15 text-slate-600 dark:text-slate-400",
};

const SEVERITY_TONE: Record<string, string> = {
  critical: "border-rose-600 bg-rose-600 text-white dark:bg-rose-600",
  high: "border-red-500/20 bg-red-500/15 text-red-600 dark:text-red-400",
  medium: "border-amber-500/20 bg-amber-500/15 text-amber-600 dark:text-amber-400",
  low: "border-slate-500/20 bg-slate-500/15 text-slate-600 dark:text-slate-400",
  info: "border-transparent bg-muted text-muted-foreground",
};

const FALLBACK_TONE =
  "border-border bg-muted/50 text-muted-foreground";

export function priorityToneClass(priority: string): string {
  const key = priority.trim().toUpperCase();
  return PRIORITY_TONE[key] ?? FALLBACK_TONE;
}

export function severityToneClass(severity: string): string {
  const key = severity.trim().toLowerCase();
  return SEVERITY_TONE[key] ?? FALLBACK_TONE;
}

export function findingToneBadgeClass(
  kind: "priority" | "severity",
  value: string,
): string {
  return cn(
    "inline-flex w-fit items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
    kind === "priority" ? "uppercase tracking-wide" : "capitalize",
    kind === "priority" ? priorityToneClass(value) : severityToneClass(value),
  );
}