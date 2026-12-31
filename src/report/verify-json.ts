import type { FindingBaselineAnnotation, ScanResult, VerifyFinding, VerifyResult } from "../types.js";

export function buildVerifyResult(
  scan: ScanResult,
  opts: {
    baselineFile: string;
    status: "pass" | "fail";
    addedCount: number;
    annotations: readonly FindingBaselineAnnotation[];
  },
): VerifyResult {
  if (scan.findings.length !== opts.annotations.length) {
    throw new Error("annotations length must match scan findings length");
  }
  const findings: VerifyFinding[] = scan.findings.map((f, i) => {
    const a = opts.annotations[i]!;
    const scan_status = f.status;
    const status = a.disposition ?? f.status;
    const status_expires_at =
      a.disposition === "accepted_risk"
        ? (a.status_expires_at ?? f.status_expires_at ?? null)
        : f.status_expires_at;
    return {
      ...f,
      scan_status,
      status,
      status_expires_at,
      in_baseline: a.in_baseline,
    };
  });
  return {
    schema_version: 2,
    report_kind: "verify",
    tool: scan.tool,
    scanned_at: scan.scanned_at,
    duration_ms: scan.duration_ms,
    target: scan.target,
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