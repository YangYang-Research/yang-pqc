export type QuantumImpact = "shor_broken" | "grover_weakened" | "classical_weak" | "ok";
export type NistStatus = "allowed" | "deprecated" | "disallowed" | "transition";
export type FindingSource = "code" | "dependency" | "config" | "cert";
export type Priority = "P1" | "P2" | "P3";
export type Severity = "error" | "warning" | "info";

export interface PolicyRule {
  id: string;
  category: string;
  patterns: string[];
  quantum: QuantumImpact;
  nist_status: NistStatus;
  recommend: string[];
  priority: Priority;
  severity: Severity;
  policy_violations?: string[];
  allowlist_tags?: string[];
}

export interface ScanLocation {
  path: string;
  line: number | null;
  snippet?: string;
}

export interface PackageRef {
  ecosystem: string;
  name: string;
  version: string;
  scope: "direct" | "transitive";
}

export interface CbomFinding {
  id: string;
  source: FindingSource;
  rule_id: string;
  algorithm?: string;
  role?: string;
  location: ScanLocation;
  quantum_impact: QuantumImpact;
  nist_status: NistStatus;
  policy_violations: string[];
  recommended: string[];
  priority: Priority;
  severity: Severity;
  notes?: string;
  package?: PackageRef;
  crypto_role?: string;
  known_algorithms?: string[];
  pqc_posture?: string;
  confidence?: "catalog" | "heuristic";
  fingerprint: string;
}

export interface ScanSummary {
  total: number;
  by_priority: Record<Priority, number>;
  by_source: Record<FindingSource, number>;
  shor_broken: number;
}

export interface ScanResult {
  schema_version: 1;
  tool: { name: string; version: string };
  scanned_at: string;
  root: string;
  policy_pack: string;
  summary: ScanSummary;
  findings: CbomFinding[];
}

export type InventoryBaseline = Record<string, Record<string, number>>;

export interface ScanOptions {
  root: string;
  policyPack: string;
  skipDeps?: boolean;
  depsOnly?: boolean;
  includeLockfilesInRipgrep?: boolean;
  excludeGlobs?: string[];
  certDir?: string;
}