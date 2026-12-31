import type { Severity } from "./types.js";

/**
 * CVSS v3.1–style severity colors (low green → critical red).
 * CLI uses these as foreground; web badges use matching pastel fills in finding-tone.ts.
 */
export const OWASP_SEVERITY_HEX: Record<Severity, string> = {
  none: "#9e9e9e",
  critical: "#c62828",
  high: "#ef6c00",
  medium: "#f9a825",
  low: "#2e7d32",
  info: "#616161",
};

export function severityOwaspHex(severity: string): string | undefined {
  const key = severity.trim().toLowerCase();
  if (key === "note") return OWASP_SEVERITY_HEX.info;
  if (key in OWASP_SEVERITY_HEX) return OWASP_SEVERITY_HEX[key as Severity];
  return undefined;
}

function ansiTruecolorFg(hex: string): string {
  const h = hex.replace("#", "");
  const r = Number.parseInt(h.slice(0, 2), 16);
  const g = Number.parseInt(h.slice(2, 4), 16);
  const b = Number.parseInt(h.slice(4, 6), 16);
  return `\x1b[38;2;${r};${g};${b}m`;
}

export function terminalSeverityColorEnabled(): boolean {
  return Boolean(process.stderr.isTTY) && !process.env.NO_COLOR;
}

/** Colorize severity text for CLI tables (truecolor ANSI). */
export function formatSeverityForTerminal(severity: string): string {
  if (!terminalSeverityColorEnabled()) return severity;
  const hex = severityOwaspHex(severity);
  if (!hex) return severity;
  const bold = severity.trim().toLowerCase() === "critical" ? "\x1b[1m" : "";
  return `${bold}${ansiTruecolorFg(hex)}${severity}\x1b[0m`;
}