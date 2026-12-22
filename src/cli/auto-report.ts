import { join } from "node:path";

function stampForFilename(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** `ypqc-YYYYMMDD-HHMMSS.json` in the process working directory. */
export function ypqcAutoReportPath(at = new Date(), cwd = process.cwd()): string {
  return join(cwd, `ypqc-${stampForFilename(at)}.json`);
}