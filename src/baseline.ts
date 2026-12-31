import { readFileSync, writeFileSync } from "node:fs";
import { normalizeScanTarget } from "./scan-target.js";
import type {
  BaselineSlot,
  CbomFinding,
  FindingBaselineAnnotation,
  FindingWorkflowStatus,
  InventoryBaseline,
  InventoryBaselineFile,
  ScanResult,
} from "./types.js";

/** Studio-reviewed states included in baseline (`yang-pqc baseline -i`). */
export const BASELINE_ELIGIBLE_WORKFLOW_STATUSES: readonly FindingWorkflowStatus[] = [
  "resolved",
  "accepted_risk",
  "false_positive",
  "compliant",
];

type BaselineEligibleStatus = BaselineSlot["status"];

export function findingsEligibleForBaseline(findings: readonly CbomFinding[]): CbomFinding[] {
  const allowed = new Set<FindingWorkflowStatus>(BASELINE_ELIGIBLE_WORKFLOW_STATUSES);
  return findings.filter((f) => allowed.has(f.status));
}

function sortBaselineSlots(slots: BaselineSlot[]): BaselineSlot[] {
  return slots.slice().sort((a, b) => {
    const pc = a.path.localeCompare(b.path);
    if (pc !== 0) return pc;
    return a.fingerprint.localeCompare(b.fingerprint);
  });
}

function slotFromFinding(f: CbomFinding): BaselineSlot {
  const status = f.status as BaselineEligibleStatus;
  const slot: BaselineSlot = {
    path: f.location.path,
    fingerprint: f.fingerprint,
    status,
  };
  if (status === "accepted_risk" && f.status_expires_at) {
    slot.status_expires_at = f.status_expires_at;
  }
  return slot;
}

export function slotsFromFindings(findings: readonly CbomFinding[]): BaselineSlot[] {
  return sortBaselineSlots(findings.map(slotFromFinding));
}

export function writeBaseline(
  path: string,
  policy: string,
  findings: readonly CbomFinding[],
): void {
  const eligible = findingsEligibleForBaseline(findings);
  const file: InventoryBaselineFile = {
    version: 1,
    policy,
    slots: slotsFromFindings(eligible),
  };
  writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
}

function isBaselineEligibleStatus(s: string): s is BaselineEligibleStatus {
  return (
    s === "resolved" ||
    s === "accepted_risk" ||
    s === "false_positive" ||
    s === "compliant"
  );
}

function isBaselineSlot(value: unknown): value is BaselineSlot {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const o = value as Record<string, unknown>;
  if (typeof o.path !== "string" || typeof o.fingerprint !== "string") return false;
  if (typeof o.status !== "string" || !isBaselineEligibleStatus(o.status)) return false;
  if (
    o.status_expires_at !== undefined &&
    o.status_expires_at !== null &&
    typeof o.status_expires_at !== "string"
  ) {
    return false;
  }
  return true;
}

export function readBaseline(path: string): InventoryBaseline {
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("baseline must be a JSON object");
  }
  const o = value as Record<string, unknown>;
  if (o.version !== 1 || typeof o.policy !== "string" || o.policy.trim() === "") {
    throw new Error("baseline file is invalid or unsupported");
  }
  if (!Array.isArray(o.slots) || o.slots.length === 0 || !o.slots.every(isBaselineSlot)) {
    throw new Error(
      "baseline file must be version 1 with a non-empty slots array; recreate with: yang-pqc baseline -i <report.json>",
    );
  }
  return {
    version: 1,
    policy: o.policy,
    slots: sortBaselineSlots(o.slots as BaselineSlot[]),
  };
}

export function parseScanReportJson(value: unknown): ScanResult {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("scan report must be a JSON object");
  }
  const o = value as Record<string, unknown>;
  if (o.schema_version !== 2) {
    throw new Error("scan report: unsupported or missing schema_version (expected 2)");
  }
  if ("root" in o) {
    throw new Error("scan report: field root is removed; use target { path, url } (schema_version 2)");
  }
  if (typeof o.policy_pack !== "string" || !o.policy_pack.trim()) {
    throw new Error("scan report missing policy_pack");
  }
  if (!Array.isArray(o.findings)) {
    throw new Error("scan report missing findings array");
  }
  const target = normalizeScanTarget(o.target);
  if (target.path === null && target.url === null) {
    throw new Error("scan report missing target (path and/or url)");
  }
  const findings = o.findings as ScanResult["findings"];
  return {
    schema_version: 2,
    tool: o.tool as ScanResult["tool"],
    scanned_at: String(o.scanned_at ?? ""),
    duration_ms: Number(o.duration_ms ?? 0),
    target,
    policy_pack: o.policy_pack as string,
    summary: o.summary as ScanResult["summary"],
    findings,
  };
}

export function readScanReport(path: string): ScanResult {
  return parseScanReportJson(JSON.parse(readFileSync(path, "utf8")));
}

/** `accepted_risk` past \`status_expires_at\` no longer matches baseline at \`at\`. */
export function isAcceptedRiskExpired(slot: BaselineSlot, at = new Date()): boolean {
  if (slot.status !== "accepted_risk") return false;
  if (!slot.status_expires_at) return false;
  const ms = Date.parse(slot.status_expires_at);
  if (Number.isNaN(ms)) return false;
  return at.getTime() > ms;
}

function matchesBaselineSlot(finding: CbomFinding, slot: BaselineSlot): boolean {
  return (
    slot.path === finding.location.path && slot.fingerprint === finding.fingerprint
  );
}

function isWaiverSlot(slot: BaselineSlot): boolean {
  return (
    slot.status === "accepted_risk" ||
    slot.status === "false_positive" ||
    slot.status === "compliant"
  );
}

/** Baseline `resolved` = fixed; scan must not still report this finding. */
export function isResolvedRegression(
  finding: CbomFinding,
  resolvedSlots: readonly BaselineSlot[],
): boolean {
  return resolvedSlots.some((s) => s.status === "resolved" && matchesBaselineSlot(finding, s));
}

function consumeWaiverSlot(
  finding: CbomFinding,
  remaining: BaselineSlot[],
  at: Date,
): BaselineSlot | undefined {
  const i = remaining.findIndex(
    (s) =>
      isWaiverSlot(s) &&
      matchesBaselineSlot(finding, s) &&
      !isAcceptedRiskExpired(s, at),
  );
  if (i < 0) return undefined;
  return remaining.splice(i, 1)[0];
}

function splitBaselineSlots(slots: readonly BaselineSlot[]): {
  resolvedSlots: BaselineSlot[];
  waiverSlots: BaselineSlot[];
} {
  const resolvedSlots: BaselineSlot[] = [];
  const waiverSlots: BaselineSlot[] = [];
  for (const s of slots) {
    if (s.status === "resolved") resolvedSlots.push(s);
    else if (isWaiverSlot(s)) waiverSlots.push(s);
  }
  return { resolvedSlots, waiverSlots };
}

export function evaluateFindingsAgainstBaseline(
  findings: readonly CbomFinding[],
  slots: readonly BaselineSlot[],
  at = new Date(),
): { annotations: FindingBaselineAnnotation[]; added: CbomFinding[] } {
  const { resolvedSlots, waiverSlots } = splitBaselineSlots(slots);
  const remaining = structuredClone(waiverSlots) as BaselineSlot[];
  const annotations: FindingBaselineAnnotation[] = [];
  const added: CbomFinding[] = [];
  for (const f of findings) {
    if (isResolvedRegression(f, resolvedSlots)) {
      annotations.push({ in_baseline: false, disposition: "resolved" });
      added.push(f);
      continue;
    }
    const slot = consumeWaiverSlot(f, remaining, at);
    if (slot) {
      annotations.push({
        in_baseline: true,
        disposition: slot.status,
        status_expires_at: slot.status_expires_at ?? null,
      });
    } else {
      annotations.push({ in_baseline: false, disposition: null });
      added.push(f);
    }
  }
  return { annotations, added };
}

/** Per finding (scan order): `true` when waived under baseline. */
export function markFindingsBaselineStatus(
  findings: readonly CbomFinding[],
  slots: readonly BaselineSlot[],
  at = new Date(),
): boolean[] {
  return evaluateFindingsAgainstBaseline(findings, slots, at).annotations.map((a) => a.in_baseline);
}

export function verifyAgainstBaseline(
  findings: readonly CbomFinding[],
  slots: readonly BaselineSlot[],
  at = new Date(),
): CbomFinding[] {
  return evaluateFindingsAgainstBaseline(findings, slots, at).added;
}