import { findingToneBadgeClass, findingToneBadgeStyle } from "@/lib/finding-tone";

import { displaySeverity, severityLabel } from "@/lib/severity";

export function FindingToneBadge({
  kind,
  value,
  priority,
}: {
  kind: "priority" | "severity";
  value: string;
  /** When kind=severity, P5 rows show Info with compliant styling. */
  priority?: string;
}) {
  const raw = value.trim() || "—";
  const label =
    kind === "severity" ? severityLabel(displaySeverity(raw, priority)) : raw;
  return (
    <span
      className={findingToneBadgeClass(kind, kind === "severity" ? raw : label, { priority })}
      style={findingToneBadgeStyle(kind, kind === "severity" ? raw : label, { priority })}
    >
      {label}
    </span>
  );
}