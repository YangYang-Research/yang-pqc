import { normalizeFindingStatus } from "@/lib/finding-status";
import { cn } from "cn";

export const PQC_LABEL_ORDER = [
  "vulnerable",
  "unresolved",
  "review",
  "inconclusive",
  "pqc_ready",
] as const;

export type PqcLabel = (typeof PQC_LABEL_ORDER)[number];

const PQC_LABEL_TEXT: Record<PqcLabel, string> = {
  vulnerable: "Vulnerable",
  unresolved: "Unresolved",
  review: "Review",
  inconclusive: "Inconclusive",
  pqc_ready: "PQC ready",
};

const PQC_LABEL_TONE: Record<PqcLabel, string> = {
  vulnerable: "border-red-500/25 bg-red-500/15 text-red-700 dark:text-red-400",
  unresolved: "border-orange-500/25 bg-orange-500/15 text-orange-700 dark:text-orange-400",
  review: "border-amber-500/25 bg-amber-500/15 text-amber-800 dark:text-amber-300",
  inconclusive: "border-slate-500/25 bg-slate-500/15 text-slate-700 dark:text-slate-300",
  pqc_ready: "border-emerald-500/25 bg-emerald-500/15 text-emerald-800 dark:text-emerald-300",
};

export function isPqcLabel(value: string): value is PqcLabel {
  return (PQC_LABEL_ORDER as readonly string[]).includes(value);
}

export function isPqcReadyRow(f: {
  status: string;
  priority?: string | null;
  severity?: string | null;
  rule_id?: string | null;
}): boolean {
  if (f.priority?.trim().toUpperCase() === "P5") return true;
  const rid = f.rule_id?.trim().toLowerCase() ?? "";
  if (rid.startsWith("inv-") || rid.startsWith("ast.inv-")) return true;
  return normalizeFindingStatus(f.status) === "compliant";
}

/** Ready = P5 only; other labels from stored `pqc_label`. */
export function normalizePqcLabelFromFinding(f: {
  pqc_label: string | null;
  status: string;
  priority?: string | null;
  severity?: string | null;
  rule_id?: string | null;
}): PqcLabel {
  if (isPqcReadyRow(f)) return "pqc_ready";
  const raw = f.pqc_label?.trim().toLowerCase();
  if (raw && isPqcLabel(raw) && raw !== "pqc_ready") return raw;
  return "unresolved";
}

export function pqcLabelDisplay(label: PqcLabel | string): string {
  const key = label.trim().toLowerCase();
  if (isPqcLabel(key)) return PQC_LABEL_TEXT[key];
  return label.trim() || "—";
}

export function pqcLabelBadgeClass(label: string): string {
  const key = label.trim().toLowerCase();
  const tone = isPqcLabel(key) ? PQC_LABEL_TONE[key] : "border-border bg-muted/50 text-muted-foreground";
  return cn(
    "inline-flex w-fit items-center rounded-md border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
    tone,
  );
}