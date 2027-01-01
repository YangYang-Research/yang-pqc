import type { CSSProperties } from "react";
import { cn } from "cn";
import { displaySeverity } from "@/lib/severity";

/** Pastel fills aligned with CVSS v3.1 risk table; CLI fg hex in src/owasp-severity-tone.ts */
const SEVERITY_PALETTE: Record<
  "critical" | "high" | "medium" | "low" | "note" | "info",
  { border: string; bg: string; text: string }
> = {
  critical: { border: "#ef9a9a", bg: "#ffcdd2", text: "#b71c1c" },
  high: { border: "#ffcc80", bg: "#ffe0b2", text: "#e65100" },
  medium: { border: "#fff176", bg: "#fff9c4", text: "#f57f17" },
  low: { border: "#a5d6a7", bg: "#c8e6c9", text: "#2e7d32" },
  note: { border: "#e0e0e0", bg: "#fafafa", text: "#616161" },
  info: {
    border: "rgba(14, 165, 233, 0.25)",
    bg: "rgba(14, 165, 233, 0.15)",
    text: "#075985",
  },
};

type SeverityPaletteKey = keyof typeof SEVERITY_PALETTE;

const PRIORITY_TONE: Record<string, string> = {
  P1: "border-red-500/20 bg-red-500/15 text-red-600 dark:text-red-400",
  P2: "border-orange-500/20 bg-orange-500/15 text-orange-700 dark:text-orange-400",
  P3: "border-amber-500/20 bg-amber-500/15 text-amber-700 dark:text-amber-400",
  P4: "border-slate-500/20 bg-slate-500/15 text-slate-600 dark:text-slate-400",
  P5: "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
};

/** Bar chart fills aligned with `PRIORITY_TONE` badge ink (Tailwind 600). */
const PRIORITY_CHART_FILL: Record<string, string> = {
  P1: "#dc2626",
  P2: "#ea580c",
  P3: "#d97706",
  P4: "#64748b",
  P5: "#059669",
};

export function priorityChartFillHex(priority: string): string {
  const key = priority.trim().toUpperCase();
  return PRIORITY_CHART_FILL[key] ?? "#a3a3a3";
}

function severityPaletteKey(severity: string): SeverityPaletteKey | null {
  const key = severity.trim().toLowerCase();
  if (key === "none" || key === "—") return "info";
  if (key in SEVERITY_PALETTE) return key as keyof typeof SEVERITY_PALETTE;
  return null;
}

/** Badge / donut fill — `SEVERITY_PALETTE.bg` (same as `findingToneBadgeStyle`). */
export function severityBackgroundHex(severity: string): string {
  const paletteKey = severityPaletteKey(severity);
  if (!paletteKey) return "#f5f5f5";
  return SEVERITY_PALETTE[paletteKey].bg;
}

/** Badge border; solid hex for rgba borders (donut / legend). */
export function severityBorderHex(severity: string): string {
  const paletteKey = severityPaletteKey(severity);
  if (!paletteKey) return "#d4d4d4";
  const border = SEVERITY_PALETTE[paletteKey].border;
  if (border.startsWith("rgba")) return "#38bdf8";
  return border;
}

export function severityForegroundHex(severity: string): string {
  const paletteKey = severityPaletteKey(severity);
  if (!paletteKey) return "#616161";
  return SEVERITY_PALETTE[paletteKey].text;
}

/** Resolved severity band for badges (P5 / none → info). */
export function resolvedSeverityBand(severity: string, priority?: string): string {
  return displaySeverity(severity.trim() || "—", priority);
}

export function findingToneBadgeStyle(
  kind: "priority" | "severity",
  value: string,
  opts?: { priority?: string },
): CSSProperties | undefined {
  if (kind !== "severity") return undefined;
  const band = resolvedSeverityBand(value, opts?.priority);
  const paletteKey = severityPaletteKey(band);
  if (!paletteKey) return undefined;
  const p = SEVERITY_PALETTE[paletteKey];
  return {
    borderWidth: 1,
    borderStyle: "solid",
    borderColor: p.border,
    backgroundColor: p.bg,
    color: p.text,
  };
}

const FALLBACK_TONE =
  "border-border bg-muted/50 text-muted-foreground";

const SEVERITY_BADGE_SHELL =
  "inline-flex w-fit items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap capitalize";

export function priorityToneClass(priority: string): string {
  const key = priority.trim().toUpperCase();
  return PRIORITY_TONE[key] ?? FALLBACK_TONE;
}

export function findingToneBadgeClass(
  kind: "priority" | "severity",
  value: string,
  opts?: { priority?: string },
): string {
  if (kind === "severity") {
    const band = resolvedSeverityBand(value, opts?.priority);
    return cn(SEVERITY_BADGE_SHELL, severityPaletteKey(band) ? null : FALLBACK_TONE);
  }
  return cn(
    "inline-flex w-fit items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap uppercase tracking-wide",
    priorityToneClass(value),
  );
}