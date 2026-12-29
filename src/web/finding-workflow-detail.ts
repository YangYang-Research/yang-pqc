import type { FindingWorkflowStatus } from "../types.js";

export type FindingWorkflowMeta = {
  note?: string;
  accepted_risk_expires_at?: string;
};

export type FindingWorkflowPatchBody = {
  status: FindingWorkflowStatus;
  workflow_note?: string | null;
  accepted_risk_expires_at?: string | null;
};

function readDetail(raw: string | null | undefined): Record<string, unknown> {
  if (!raw?.trim()) return {};
  try {
    const parsed = JSON.parse(raw) as unknown;
    return parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

export function mergeWorkflowIntoDetailJson(
  existingJson: string | null | undefined,
  patch: FindingWorkflowPatchBody,
): string | null {
  const detail = readDetail(existingJson);
  const prev =
    detail.workflow && typeof detail.workflow === "object" && !Array.isArray(detail.workflow)
      ? ({ ...(detail.workflow as FindingWorkflowMeta) } as FindingWorkflowMeta)
      : {};

  if (patch.workflow_note !== undefined) {
    const trimmed = patch.workflow_note?.trim() ?? "";
    if (trimmed) prev.note = trimmed;
    else delete prev.note;
  }

  if (patch.status !== "accepted_risk") {
    delete prev.accepted_risk_expires_at;
  } else if (patch.accepted_risk_expires_at !== undefined) {
    const day = patch.accepted_risk_expires_at?.trim() ?? "";
    if (/^\d{4}-\d{2}-\d{2}$/.test(day)) prev.accepted_risk_expires_at = day;
    else delete prev.accepted_risk_expires_at;
  }

  if (Object.keys(prev).length === 0) delete detail.workflow;
  else detail.workflow = prev;

  return Object.keys(detail).length > 0 ? JSON.stringify(detail) : null;
}