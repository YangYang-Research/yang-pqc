/** Post-quantum risk class for a classical primitive (not NIST category). */
export type PostQuantumImpact = "shor_broken" | "grover_weakened" | "classical_weak" | "ok";
/** @deprecated Use PostQuantumImpact */
export type QuantumImpact = PostQuantumImpact;
export type NistStatus = "allowed" | "deprecated" | "disallowed" | "transition";
export type FindingSource = "code" | "dependency" | "config" | "cert";
export type Priority = "P1" | "P2" | "P3";
export type Severity = "info" | "low" | "medium" | "high" | "critical";

/** Finding workflow state in CBOM JSON / Studio (scan export defaults to `open`). */
export type FindingWorkflowStatus =
  | "open"
  | "in_progress"
  | "resolved"
  | "accepted_risk"
  | "false_positive";

export interface PolicyRule {
  id: string;
  category: string;
  patterns: string[];
  post_quantum: PostQuantumImpact;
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
  /** Merged scan: distinct policy packs that flagged this location (yyng-default merge). */
  policies?: string[];
  /** Merged scan: all rule ids rolled into this finding. */
  rule_ids?: string[];
  algorithm?: string;
  role?: string;
  location: ScanLocation;
  post_quantum_impact: PostQuantumImpact;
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
  /** ISO-8601 when this finding was detected in this scan export. */
  found: string;
  /** Set to `open` at scan time; updated in Yang Studio after CBOM upload. */
  status: FindingWorkflowStatus;
  /** ISO-8601 end of accepted-risk disposition; Studio sets for `accepted_risk` only. */
  status_expires_at?: string | null;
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
  /** Wall-clock scan duration (discovery through post-process). */
  duration_ms: number;
  root: string;
  policy_pack: string;
  summary: ScanSummary;
  findings: CbomFinding[];
}

/** Per-finding verify outcome against baseline slots. */
export interface FindingBaselineAnnotation {
  in_baseline: boolean;
  /** Baseline slot `status` when mapped (incl. `resolved` regression). */
  disposition: BaselineSlot["status"] | null;
  status_expires_at?: string | null;
}

export interface VerifyFinding extends CbomFinding {
  in_baseline: boolean;
  /** Workflow status from scan export before verify overlay. */
  scan_status: FindingWorkflowStatus;
}

/** Auto-saved under `yang-pqc-workspace/verify/ypqc-verify-*.json`. */
export interface VerifyResult {
  schema_version: 1;
  report_kind: "verify";
  tool: { name: string; version: string };
  scanned_at: string;
  duration_ms: number;
  root: string;
  policy_pack: string;
  baseline_file: string;
  status: "pass" | "fail";
  added_count: number;
  summary: ScanSummary;
  findings: VerifyFinding[];
}

export interface BaselineSlot {
  path: string;
  fingerprint: string;
  status: Extract<FindingWorkflowStatus, "resolved" | "accepted_risk" | "false_positive">;
  status_expires_at?: string | null;
}

/** On-disk baseline (`version: 1`, reviewed finding slots). */
export interface InventoryBaselineFile {
  version: 1;
  policy: string;
  slots: BaselineSlot[];
}

export interface InventoryBaseline {
  version: 1;
  policy: string;
  slots: BaselineSlot[];
}

export interface ScanReporter {
  phase(name: string, detail?: string): void;
  phaseDone(name: string, findingCount: number, detail?: string): void;
  phaseFail(name: string, message?: string): void;
  /** Live status line (TTY): current file or folder under the active step */
  progress(relativePath: string): void;
  clearProgress(): void;
  note(message: string): void;
  /** After `-g` fetch, repoint walk/scan progress at the checkout. */
  setScanRoot?(root: string): void;
}

export interface ScanOptions {
  root: string;
  policyPack: string;
  /** Directory walk + ripgrep depth; default 10, CLI max 20 */
  maxDepth?: number;
  /** Extra repo-relative globs (merged with built-in excludes). Repeatable on CLI. */
  excludeGlobs?: string[];
  /** Live HTTPS/TLS endpoints to probe (policy tls rules). */
  tlsUrls?: string[];
  /** When false, skip repo discovery and file scanners (URL-only mode). */
  filesystemScan?: boolean;
  /** GitHub/GitLab `-g/--git` source; fetched in Discovery before walk. */
  gitSource?: string;
  reporter?: ScanReporter;
}