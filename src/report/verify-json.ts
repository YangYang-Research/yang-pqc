import type { ScanResult, VerifyResult } from "../types.js";

export function buildVerifyResult(
  scan: ScanResult,
  opts: {
    baselineFile: string;
    status: "pass" | "fail";
    addedCount: number;
    inBaseline: readonly boolean[];
  },
): VerifyResult {
  if (scan.findings.length !== opts.inBaseline.length) {
    throw new Error("inBaseline length must match scan findings length");
  }
  const findings = scan.findings.map((f, i) => ({
    ...f,
    in_baseline: opts.inBaseline[i] ?? false,
  }));
  return {
    schema_version: 1,
    report_kind: "verify",
    tool: scan.tool,
    scanned_at: scan.scanned_at,
    duration_ms: scan.duration_ms,
    root: scan.root,
    policy_pack: scan.policy_pack,
    baseline_file: opts.baselineFile,
    status: opts.status,
    added_count: opts.addedCount,
    summary: scan.summary,
    findings,
  };
}

export function renderVerifyJson(doc: VerifyResult): string {
  return `${JSON.stringify(doc, null, 2)}\n`;
}