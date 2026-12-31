import { debugRoleHeader } from "@/lib/debug-role";

export type ServerRuntime = {
  mode: "debug" | "production";
  debugRoleSwitch: boolean;
  version?: string;
};

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const roleHeader = debugRoleHeader();
  const res = await fetch(path, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(roleHeader ? { "x-role": roleHeader } : {}),
      ...(init?.headers ?? {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok) throw new Error((data as { error?: string }).error ?? res.statusText);
  return data;
}

export type ProjectRow = {
  id: string;
  name: string;
  description: string | null;
  created_at: string;
  report_count: number;
};

export type ReportPriorityCounts = {
  P1: number;
  P2: number;
  P3: number;
  P4: number;
  P5: number;
};

export type ReportRow = {
  id: string;
  project_id: string;
  /** Set when listing scans across the workspace (`GET /api/reports` without project_id). */
  project_name?: string;
  scan_series_id: string;
  scan_version: number;
  /** Versions in this scan series (project list is one row per series). */
  version_count?: number;
  display_name: string;
  scanned_at: string;
  policy_pack: string;
  /** v1 report id (import new version parent). */
  series_root_report_id?: string;
  /** v1 policy when listing series heads (import new version). */
  series_root_policy_pack?: string;
  findings_count: number;
  severity_counts?: Record<string, number>;
  quantum_readiness_score?: number | null;
  by_priority?: ReportPriorityCounts;
  import_source: string;
  created_at: string;
};

export type ScanTarget = {
  path: string | null;
  url: string | null;
};

export type { PortfolioDashboardSummary } from "@/lib/dashboard-stats";

export type ApiKeyRow = {
  id: string;
  name: string;
  key_prefix: string;
  project_id: string | null;
  project_name: string | null;
  created_at: string;
  last_used_at: string | null;
};