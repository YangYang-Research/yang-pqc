import { readFileSync, writeFileSync } from "node:fs";
import type { CbomFinding, InventorySnapshotCounts, InventorySnapshotFile } from "./types.js";

export function countSnapshot(findings: readonly CbomFinding[]): InventorySnapshotCounts {
  const counts: InventorySnapshotCounts = {};
  for (const f of findings) {
    const byFp = counts[f.location.path] ??= {};
    byFp[f.fingerprint] = (byFp[f.fingerprint] ?? 0) + 1;
  }
  return sortSnapshotCounts(counts);
}

function sortSnapshotCounts(counts: InventorySnapshotCounts): InventorySnapshotCounts {
  return Object.fromEntries(
    Object.entries(counts)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([file, fps]) => [
        file,
        Object.fromEntries(Object.entries(fps).sort(([a], [b]) => a.localeCompare(b))),
      ]),
  );
}

export function writeSnapshot(
  path: string,
  policy: string,
  findings: readonly CbomFinding[],
): void {
  const file: InventorySnapshotFile = {
    version: 1,
    policy,
    counts: countSnapshot(findings),
  };
  writeFileSync(path, `${JSON.stringify(file, null, 2)}\n`);
}

function isFingerprintCounts(value: unknown): value is InventorySnapshotCounts {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  return Object.values(value).every(
    (v) => typeof v === "object" && v !== null && !Array.isArray(v),
  );
}

export function readSnapshot(path: string): InventorySnapshotFile {
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("snapshot must be a JSON object");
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
      "snapshot file has no policy metadata; recreate with: yang-pqc snapshot -c -p <path> -o <file>",
    );
  }
  throw new Error("snapshot file is invalid or unsupported");
}

export function verifyAgainstSnapshot(
  findings: readonly CbomFinding[],
  counts: InventorySnapshotCounts,
): CbomFinding[] {
  const remaining = structuredClone(counts);
  const added: CbomFinding[] = [];
  for (const f of findings) {
    const byFp = remaining[f.location.path];
    const allowance = byFp?.[f.fingerprint] ?? 0;
    if (byFp !== undefined && allowance > 0) {
      byFp[f.fingerprint] = allowance - 1;
    } else {
      added.push(f);
    }
  }
  return added;
}