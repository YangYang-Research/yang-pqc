import { findingToneBadgeClass } from "@/lib/finding-tone";

export function FindingToneBadge({
  kind,
  value,
}: {
  kind: "priority" | "severity";
  value: string;
}) {
  const label = value.trim() || "—";
  return <span className={findingToneBadgeClass(kind, label)}>{label}</span>;
}