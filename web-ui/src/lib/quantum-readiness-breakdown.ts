import type { ScanFindingRow } from "@/lib/scan-finding";

/** Bar segment order (left → right). */
export const PQC_LABEL_BAR_ORDER = [
  "vulnerable",
  "unresolved",
  "review",
  "inconclusive",
  "pqc_ready",
] as const;

export type PqcLabel = (typeof PQC_LABEL_BAR_ORDER)[number];

const LABEL_WEIGHT: Record<PqcLabel, number> = {
  vulnerable: 10,
  unresolved: 5,
  review: 3,
  inconclusive: 2,
  pqc_ready: 0,
};

export type QuantumBreakdownSegment = {
  label: PqcLabel;
  penalty: number;
  count: number;
  /** Share of the 0–100 bar (penalty points or readiness score for pqc_ready). */
  widthPercent: number;
};

export type QuantumReadinessBreakdown = {
  score: number;
  totalPenalty: number;
  segments: QuantumBreakdownSegment[];
};

function parseSourceScope(detail_json: string | null): string | undefined {
  if (!detail_json?.trim()) return undefined;
  try {
    const d = JSON.parse(detail_json) as { source_scope?: string };
    return d.source_scope?.trim() || undefined;
  } catch {
    return undefined;
  }
}

function productionFinding(f: ScanFindingRow): boolean {
  const scope = parseSourceScope(f.detail_json);
  return scope !== "test" && scope !== "vendored";
}

function normalizePqcLabel(f: ScanFindingRow): PqcLabel {
  const pri = f.priority?.trim().toUpperCase();
  const sev = f.severity?.trim().toLowerCase();
  if (pri === "P5" || f.rule_id?.trim().toLowerCase().startsWith("inv-")) {
    return "pqc_ready";
  }
  const key = f.pqc_label?.trim().toLowerCase();
  if (key && PQC_LABEL_BAR_ORDER.includes(key as PqcLabel) && key !== "pqc_ready") {
    return key as PqcLabel;
  }
  return "unresolved";
}

/** Mirrors `src/scan/quantum-score.ts`; bar widths = penalty pts per label + score on `pqc_ready`. */
export function computeQuantumReadinessBreakdown(
  findings: ScanFindingRow[],
): QuantumReadinessBreakdown {
  const counts: Record<PqcLabel, number> = {
    vulnerable: 0,
    unresolved: 0,
    review: 0,
    inconclusive: 0,
    pqc_ready: 0,
  };
  const penaltyByLabel: Record<PqcLabel, number> = {
    vulnerable: 0,
    unresolved: 0,
    review: 0,
    inconclusive: 0,
    pqc_ready: 0,
  };

  let hasProd = false;
  let totalPenalty = 0;
  for (const f of findings) {
    if (!productionFinding(f)) continue;
    hasProd = true;
    const label = normalizePqcLabel(f);
    counts[label] += 1;
    let w = LABEL_WEIGHT[label];
    if (f.priority === "P1") w *= 1.25;
    penaltyByLabel[label] += w;
    totalPenalty += w;
  }

  const rawScore = !hasProd ? 100 : 100 - totalPenalty;
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  const segments: QuantumBreakdownSegment[] = [];
  for (const label of PQC_LABEL_BAR_ORDER) {
    if (label === "pqc_ready") {
      segments.push({
        label,
        penalty: 0,
        count: counts.pqc_ready,
        widthPercent: score,
      });
      continue;
    }
    const penalty = penaltyByLabel[label];
    segments.push({
      label,
      penalty,
      count: counts[label],
      widthPercent: penalty,
    });
  }

  const widthSum = segments.reduce((n, s) => n + s.widthPercent, 0);
  if (widthSum !== score + totalPenalty && segments.length > 0) {
    const ready = segments.find((s) => s.label === "pqc_ready");
    if (ready) {
      ready.widthPercent = Math.max(0, 100 - totalPenalty);
    }
  }

  return { score, totalPenalty, segments };
}