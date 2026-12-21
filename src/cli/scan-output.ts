import { extname } from "node:path";
import type { ScanResult } from "../types.js";
import { renderMarkdown } from "../report/markdown.js";
import { renderCycloneDx } from "../report/cyclonedx.js";
import { renderSarif } from "../report/sarif.js";

export const SCAN_FORMATS = ["json", "md", "cyclonedx", "sarif"] as const;
export type ScanFormat = (typeof SCAN_FORMATS)[number];

const FORMAT_EXT: Record<ScanFormat, string> = {
  json: ".json",
  md: ".md",
  cyclonedx: ".json",
  sarif: ".sarif",
};

export function parseScanFormat(raw: string | undefined): ScanFormat | undefined {
  if (!raw) return undefined;
  const norm = raw.trim().toLowerCase();
  if (norm === "markdown") return "md";
  return SCAN_FORMATS.find((f) => f === norm);
}

export function formatExtension(format: ScanFormat): string {
  return FORMAT_EXT[format];
}

export function assertOutputExtension(filePath: string, format: ScanFormat): void {
  const ext = extname(filePath).toLowerCase();
  const want = FORMAT_EXT[format];
  if (ext !== want) {
    throw new Error(
      `Output file extension must be "${want}" for format "${format}" (got "${ext || "(none)"}" on ${filePath})`,
    );
  }
}

export function renderScanOutput(result: ScanResult, format: ScanFormat): string {
  switch (format) {
    case "json":
      return `${JSON.stringify(result, null, 2)}\n`;
    case "md":
      return renderMarkdown(result);
    case "cyclonedx":
      return `${JSON.stringify(renderCycloneDx(result), null, 2)}\n`;
    case "sarif":
      return `${JSON.stringify(renderSarif(result), null, 2)}\n`;
    default: {
      const _x: never = format;
      return _x;
    }
  }
}