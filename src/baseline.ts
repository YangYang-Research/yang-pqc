import { readFileSync, writeFileSync } from "node:fs";
import type { CbomFinding, InventoryBaseline } from "./types.js";

export function countBaseline(findings: readonly CbomFinding[]): InventoryBaseline {
  const baseline: InventoryBaseline = {};
  for (const f of findings) {
    const counts = baseline[f.location.path] ??= {};
    counts[f.fingerprint] = (counts[f.fingerprint] ?? 0) + 1;
  }
  return sortBaseline(baseline);
}

function sortBaseline(baseline: InventoryBaseline): InventoryBaseline {
  return Object.fromEntries(
    Object.entries(baseline)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([file, counts]) => [
        file,
        Object.fromEntries(Object.entries(counts).sort(([a], [b]) => a.localeCompare(b))),
      ]),
  );
}

export function writeBaseline(path: string, findings: readonly CbomFinding[]): void {
  writeFileSync(path, `${JSON.stringify(countBaseline(findings), null, 2)}\n`);
}

export function readBaseline(path: string): InventoryBaseline {
  const value: unknown = JSON.parse(readFileSync(path, "utf8"));
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("baseline must be a JSON object");
  }
  return value as InventoryBaseline;
}

export function verifyAgainstBaseline(
  findings: readonly CbomFinding[],
  baseline: InventoryBaseline,
): CbomFinding[] {
  const remaining = structuredClone(baseline);
  const added: CbomFinding[] = [];
  for (const f of findings) {
    const counts = remaining[f.location.path];
    const allowance = counts?.[f.fingerprint] ?? 0;
    if (counts !== undefined && allowance > 0) {
      counts[f.fingerprint] = allowance - 1;
    } else {
      added.push(f);
    }
  }
  return added;
}