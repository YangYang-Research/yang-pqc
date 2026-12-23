import { readFileSync, writeFileSync } from "node:fs";
import type {
  CbomFinding,
  InventoryBaselineCounts,
  InventoryBaselineFile,
  ScanResult,
} from "./types.js";

export function countBaseline(findings: readonly CbomFinding[]): InventoryBaselineCounts {
  const counts: InventoryBaselineCounts = {};
  for (const f of findings) {
    const byFp = counts[f.location.path] ??= {};
    byFp[f.fingerprint] = (byFp[f.fingerprint] ?? 0) + 1;
  }
  return sortBaselineCounts(counts);
}

function sortBaselineCounts(counts: InventoryBaselineCounts): InventoryBaselineCounts {
  return Object.fromEntries(
    Object.entries(counts)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([file, fps]) => [
        file,
        Object.fromEntries(Object.entries(fps).sort(([a], [b]) => a.localeCompare(b))),
      ]),
  );
}

export function writeBaseline(
  path: string,
  policy: string,
  findings: readonly CbomFinding[],
): void {
  const file: InventoryBaselineFile = {
    version: 1,
    policy,
    counts: countBaseline(findings),
  };
  writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
}

function isFingerprintCounts(value: unknown): value is InventoryBaselineCounts {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  return Object.values(value).every(
    (v) => typeof v === "object" && v !== null && !Array.isArray(v),
  );
}

export function readBaseline(path: string): InventoryBaselineFile {
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("baseline must be a JSON object");
  }
  const o = value as Record<string, unknown>;
  if (
    o.version === 1 &&
    typeof o.policy === "string" &&
    o.policy.trim() !== "" &&
    isFingerprintCounts(o.counts)
  ) {
    return { version: 1, policy: o.policy, counts: o.counts };
  }
  if (isFingerprintCounts(value) && !("policy" in o)) {
    throw new Error(
      "baseline file has no policy metadata; recreate with: yang-pqc baseline -i <report.json> -o <baseline.json>",
    );
  }
  throw new Error("baseline file is invalid or unsupported");
}

export function readScanReport(path: string): ScanResult {
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("scan report must be a JSON object");
  }
  const o = value as Record<string, unknown>;
  if (o.schema_version !== 1) {
    throw new Error("scan report: unsupported or missing schema_version (expected 1)");
  }
  if (typeof o.policy_pack !== "string" || !o.policy_pack.trim()) {
    throw new Error("scan report missing policy_pack");
  }
  if (!Array.isArray(o.findings)) {
    throw new Error("scan report missing findings array");
  }
  return value as ScanResult;
}

function consumeBaselineSlot(
  finding: CbomFinding,
  remaining: InventoryBaselineCounts,
): boolean {
  const byFp = remaining[finding.location.path];
  const allowance = byFp?.[finding.fingerprint] ?? 0;
  if (byFp !== undefined && allowance > 0) {
    byFp[finding.fingerprint] = allowance - 1;
    return true;
  }
  return false;
}

/** Per finding (scan order): `true` if matched an allowed baseline fingerprint slot. */
export function markFindingsBaselineStatus(
  findings: readonly CbomFinding[],
  counts: InventoryBaselineCounts,
): boolean[] {
  const remaining = structuredClone(counts);
  return findings.map((f) => consumeBaselineSlot(f, remaining));
}

export function verifyAgainstBaseline(
  findings: readonly CbomFinding[],
  counts: InventoryBaselineCounts,
): CbomFinding[] {
  const remaining = structuredClone(counts);
  const added: CbomFinding[] = [];
  for (const f of findings) {
    if (!consumeBaselineSlot(f, remaining)) {
      added.push(f);
    }
  }
  return added;
}