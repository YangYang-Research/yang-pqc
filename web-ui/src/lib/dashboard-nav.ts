import { projectIdFromRoute } from "@/lib/project-paths";

export type DashboardTab = "dashboard" | "projects" | "import" | "api-keys";

export const DASHBOARD_PATH: Record<DashboardTab, string> = {
  dashboard: "/",
  projects: "/projects",
  import: "/import",
  "api-keys": "/api-key",
};

const PATH_TO_TAB: Record<string, DashboardTab> = {
  "/": "dashboard",
  "/projects": "projects",
  "/import": "import",
  "/api-key": "api-keys",
};

export function tabFromPathname(pathname: string): DashboardTab | null {
  const path = pathname.replace(/\/+$/, "") || "/";
  if (PATH_TO_TAB[path]) return PATH_TO_TAB[path];
  if (projectIdFromRoute(pathname)) return "projects";
  return null;
}

export function pathnameForTab(tab: DashboardTab): string {
  return DASHBOARD_PATH[tab];
}

export const APP_PATHS = Object.values(DASHBOARD_PATH);