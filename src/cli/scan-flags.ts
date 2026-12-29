import type { CliFlagValue } from "./exclude-flags.js";
import type { CompliancePosture, PqcLabel, SourceScope } from "../types.js";

export function collectRepeatableFlag(flags: Map<string, CliFlagValue>, key: string): string[] {
  const raw = flags.get(key);
  if (raw === undefined || raw === true) return [];
  const list = (Array.isArray(raw) ? raw : [raw]).filter((v): v is string => typeof v === "string");
  return list.flatMap((s) => s.split(",")).map((s) => s.trim()).filter(Boolean);
}

const SOURCE_SCOPES: SourceScope[] = ["source", "test", "vendored", "dependency"];
const PQC_LABELS: PqcLabel[] = ["vulnerable", "review", "pqc_ready", "unresolved", "inconclusive"];
const COMPLIANCE_POSTURES: CompliancePosture[] = [
  "exposed",
  "interim",
  "cnsa_2_ready",
  "pq_native",
  "unknown",
];

export function parseExcludeScopes(flags: Map<string, CliFlagValue>): SourceScope[] | undefined {
  const raw = collectRepeatableFlag(flags, "exclude-scope");
  if (!raw.length) return undefined;
  const out: SourceScope[] = [];
  for (const token of raw) {
    const norm = token.toLowerCase() as SourceScope;
    if (SOURCE_SCOPES.includes(norm)) out.push(norm);
  }
  return out.length ? out : undefined;
}

export function parseFailOnLabels(flags: Map<string, CliFlagValue>): PqcLabel[] | undefined {
  return parseFailOnGates(flags).labels;
}

export function parseFailOnPostures(flags: Map<string, CliFlagValue>): CompliancePosture[] | undefined {
  return parseFailOnGates(flags).postures;
}

export function parseFailOnGates(flags: Map<string, CliFlagValue>): {
  labels?: PqcLabel[];
  postures?: CompliancePosture[];
} {
  const raw = collectRepeatableFlag(flags, "fail-on");
  if (!raw.length) return {};
  const labels: PqcLabel[] = [];
  const postures: CompliancePosture[] = [];
  for (const token of raw) {
    const norm = token.toLowerCase().replace(/-/g, "_");
    if (PQC_LABELS.includes(norm as PqcLabel)) labels.push(norm as PqcLabel);
    if (COMPLIANCE_POSTURES.includes(norm as CompliancePosture)) {
      postures.push(norm as CompliancePosture);
    }
    if (norm === "cnsa2_ready" || norm === "cnsa_2") postures.push("cnsa_2_ready");
  }
  return {
    ...(labels.length ? { labels } : {}),
    ...(postures.length ? { postures } : {}),
  };
}

export function flagBool(flags: Map<string, CliFlagValue>, name: string): boolean {
  const v = flags.get(name);
  return v === true || v === "true" || v === "1";
}