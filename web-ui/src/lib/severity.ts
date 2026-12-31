/** P5 / compliant inventory → info; legacy `none` coerced away. */
export function displaySeverity(severity: string, priority?: string): string {
  const sev = severity.trim().toLowerCase();
  const pri = priority?.trim().toUpperCase();
  if (pri === "P5" || sev === "none") return "info";
  return sev || "—";
}

export function severityLabel(severity: string): string {
  const s = severity.trim().toLowerCase();
  if (!s || s === "—") return "—";
  return s.charAt(0).toUpperCase() + s.slice(1);
}