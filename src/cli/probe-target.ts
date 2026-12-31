/** Human label for CBOM `root` / UI when scan is remote probe only (no `-p`/`-g`). */
export function probeScanTargetLabel(
  urlInputs: string[],
  probes: {
    tlsLogPath?: string;
    auditLocalKeys?: boolean;
  },
): string {
  if (urlInputs.length) return urlInputs.join(", ");
  if (probes.tlsLogPath) return probes.tlsLogPath;
  if (probes.auditLocalKeys) return "~/.ssh (local audit)";
  return "remote probes";
}