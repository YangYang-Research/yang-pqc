import {
  POST_QUANTUM_IMPACT_ORDER,
  SOURCE_SCOPE_ORDER,
  type PostQuantumImpactKey,
  type SourceScopeKey,
} from "@/lib/dimension-display";

/** Format policy_violations_json / recommended_json from the API. */
export function formatFindingJsonList(raw: string | null | undefined): string {
  if (!raw?.trim()) return "—";
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) {
      const parts = parsed.map((entry) => String(entry).trim()).filter(Boolean);
      return parts.length > 0 ? parts.join(", ") : "—";
    }
  } catch {
    /* fallback */
  }
  return raw;
}

type LocationJson = {
  path?: string;
  line?: number | null;
  snippet?: string;
};

function parseLocationJson(raw: string | null | undefined): LocationJson | null {
  if (!raw?.trim()) return null;
  try {
    return JSON.parse(raw) as LocationJson;
  } catch {
    return null;
  }
}

export function locationLabelFromJson(raw: string | null | undefined): string {
  const loc = parseLocationJson(raw);
  if (loc?.path) return loc.line ? `${loc.path}:${loc.line}` : loc.path;
  return "—";
}

export function locationSnippetFromJson(raw: string | null | undefined): string | null {
  const text = parseLocationJson(raw)?.snippet?.trim();
  return text || null;
}

export type StoredKeyProfile = {
  kind?: string;
  bits?: number;
  curve?: string;
  label?: string;
  grade?: string;
  pq_algorithm?: string;
};

export type StoredPlaybook = {
  summary?: string;
  steps?: string[];
  stacks?: Record<string, string>;
  agent_prompt?: string;
};

export type StoredFindingWorkflow = {
  note?: string;
  accepted_risk_expires_at?: string;
};

export type StoredFindingDetail = {
  key_profile?: StoredKeyProfile;
  playbook?: StoredPlaybook;
  source_scope?: string;
  compliance_tier?: string;
  workflow?: StoredFindingWorkflow;
};

export function parseFindingDetailJson(raw: string | null | undefined): StoredFindingDetail | null {
  if (!raw?.trim()) return null;
  try {
    const parsed = JSON.parse(raw) as StoredFindingDetail;
    if (!parsed || typeof parsed !== "object") return null;
    return parsed;
  } catch {
    return null;
  }
}

export function findingSourceScopeKeyFromDetail(
  detailJson: string | null | undefined,
): SourceScopeKey | null {
  const s = parseFindingDetailJson(detailJson)?.source_scope?.trim().toLowerCase();
  if (s && (SOURCE_SCOPE_ORDER as readonly string[]).includes(s)) {
    return s as SourceScopeKey;
  }
  return null;
}

export function findingPostQuantumImpactKey(
  raw: string | null | undefined,
): PostQuantumImpactKey | null {
  const s = raw?.trim().toLowerCase();
  if (s && (POST_QUANTUM_IMPACT_ORDER as readonly string[]).includes(s)) {
    return s as PostQuantumImpactKey;
  }
  return null;
}