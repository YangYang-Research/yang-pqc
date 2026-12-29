export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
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

export type ReportRow = {
  id: string;
  project_id: string;
  display_name: string;
  scanned_at: string;
  policy_pack: string;
  findings_count: number;
  import_source: string;
  created_at: string;
  scan_root: string;
};

export type ApiKeyRow = {
  id: string;
  name: string;
  key_prefix: string;
  project_id: string | null;
  project_name: string | null;
  created_at: string;
  last_used_at: string | null;
};