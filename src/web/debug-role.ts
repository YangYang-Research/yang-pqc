import type { IncomingMessage } from "node:http";
import type { WebServerRuntime } from "./web-server-runtime.js";
import { parseWorkspaceRole, type WorkspaceRole } from "./workspace-role.js";

export const DEBUG_ROLE_HEADER = "x-role";

function headerValue(raw: string | string[] | undefined): string | undefined {
  if (raw == null) return undefined;
  const value = Array.isArray(raw) ? raw[0] : raw;
  const trimmed = value?.trim() ?? "";
  return trimmed.length > 0 ? trimmed : undefined;
}

/** `undefined` = no override; `"invalid"` = present but not a workspace role. */
export function parseDebugRoleHeader(
  req: IncomingMessage,
): WorkspaceRole | "invalid" | undefined {
  const raw = headerValue(req.headers[DEBUG_ROLE_HEADER]);
  if (raw == null) return undefined;
  return parseWorkspaceRole(raw) ?? "invalid";
}

/**
 * RBAC role for this request. Production always uses the stored account role.
 * Debug: valid `x-role` replaces it; missing header keeps the stored role.
 */
export function resolveRequestRole(
  storedRole: WorkspaceRole | null,
  req: IncomingMessage,
  runtime: WebServerRuntime,
): WorkspaceRole | null {
  if (!storedRole) return null;
  if (!runtime.allowDebugRoleHeader) return storedRole;
  const override = parseDebugRoleHeader(req);
  if (override == null || override === "invalid") return storedRole;
  return override;
}