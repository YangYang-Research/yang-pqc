export type WorkspaceRole = "admin" | "maintainer" | "viewer";

export const WORKSPACE_ROLES: WorkspaceRole[] = ["admin", "maintainer", "viewer"];

export function parseWorkspaceRole(value: unknown): WorkspaceRole | null {
  const r = typeof value === "string" ? value.trim().toLowerCase() : "";
  return WORKSPACE_ROLES.includes(r as WorkspaceRole) ? (r as WorkspaceRole) : null;
}

/** API keys — workspace access tokens (admin only). */
export function canAccessApiKeys(role: WorkspaceRole): boolean {
  return role === "admin";
}

/** User list and role assignment (admin only). */
export function canAccessUserAdmin(role: WorkspaceRole): boolean {
  return role === "admin";
}

export function canWriteWorkspace(role: WorkspaceRole): boolean {
  return role === "admin" || role === "maintainer";
}