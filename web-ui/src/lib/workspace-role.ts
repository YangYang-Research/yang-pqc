export type WorkspaceRole = "admin" | "maintainer" | "viewer";

export const WORKSPACE_ROLES: WorkspaceRole[] = ["admin", "maintainer", "viewer"];

export const WORKSPACE_ROLE_LABEL: Record<WorkspaceRole, string> = {
  admin: "Admin",
  maintainer: "Maintainer",
  viewer: "Viewer",
};

export function canAccessApiKeys(role: WorkspaceRole): boolean {
  return role === "admin";
}

export function canAccessUserAdmin(role: WorkspaceRole): boolean {
  return role === "admin";
}

export function canWriteWorkspace(role: WorkspaceRole): boolean {
  return role === "admin" || role === "maintainer";
}