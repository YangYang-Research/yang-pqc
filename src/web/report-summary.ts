import type { Priority } from "../types.js";

const PRIORITIES: Priority[] = ["P1", "P2", "P3", "P4", "P5"];

export const EMPTY_BY_PRIORITY: Record<Priority, number> = {
  P1: 0,
  P2: 0,
  P3: 0,
  P4: 0,
  P5: 0,
};

function parseSummaryJson(raw: unknown): Record<string, unknown> | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

export function byPriorityFromSummaryJson(raw: unknown): Record<Priority, number> {
  const summary = parseSummaryJson(raw);
  const bp = summary?.by_priority;
  if (!bp || typeof bp !== "object") return { ...EMPTY_BY_PRIORITY };
  const out = { ...EMPTY_BY_PRIORITY };
  for (const p of PRIORITIES) {
    const n = (bp as Record<string, unknown>)[p];
    if (typeof n === "number" && Number.isFinite(n) && n >= 0) out[p] = Math.floor(n);
  }
  return out;
}

export function riskPriorityTotal(by: Record<Priority, number>): number {
  return by.P1 + by.P2 + by.P3 + by.P4;
}

export function quantumReadinessScoreFromSummaryJson(raw: unknown): number | null {
  const summary = parseSummaryJson(raw);
  if (!summary) return null;
  const n = summary.quantum_readiness_score;
  if (typeof n !== "number" || !Number.isFinite(n)) return null;
  return Math.max(0, Math.min(100, Math.round(n)));
}