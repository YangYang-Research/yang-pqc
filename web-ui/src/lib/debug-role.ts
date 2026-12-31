import { WORKSPACE_ROLES, type WorkspaceRole } from "@/lib/workspace-role";

const STORAGE_KEY = "ypqc.debugRole";

let headerEnabled = false;
let currentOverride: WorkspaceRole | null = null;

function isWorkspaceRole(value: string | null): value is WorkspaceRole {
  return value != null && (WORKSPACE_ROLES as string[]).includes(value);
}

export function setDebugRoleHeaderEnabled(enabled: boolean): void {
  headerEnabled = enabled;
  if (!enabled) currentOverride = null;
}

export function loadStoredDebugRole(): WorkspaceRole | null {
  try {
    const raw = sessionStorage.getItem(STORAGE_KEY);
    return isWorkspaceRole(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function setDebugRoleOverride(role: WorkspaceRole | null): void {
  currentOverride = role;
  try {
    if (role) sessionStorage.setItem(STORAGE_KEY, role);
    else sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore quota / private mode */
  }
}

export function debugRoleHeader(): string | undefined {
  if (!headerEnabled || !currentOverride) return undefined;
  return currentOverride;
}

export function clearDebugRoleOverride(): void {
  setDebugRoleOverride(null);
}