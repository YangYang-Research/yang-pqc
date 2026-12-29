import { FileJson, FolderKanban, KeyRound, LayoutDashboard } from "lucide-react";
import type { SidebarData } from "@/components/application-shell1";
import { DASHBOARD_PATH, type DashboardTab } from "@/lib/dashboard-nav";

export const NAV_LABEL: Record<DashboardTab, string> = {
  dashboard: "Dashboard",
  projects: "Projects",
  import: "Import",
  "api-keys": "API keys",
};

export const TAB_BY_LABEL: Record<string, DashboardTab> = {
  Dashboard: "dashboard",
  Projects: "projects",
  Import: "import",
  "API keys": "api-keys",
};

export function buildSidebarData(hasProject: boolean): SidebarData {
  const scopedDisabled = !hasProject;
  return {
    logo: {
      src: "",
      alt: "yang-pqc",
      title: "yang-pqc",
      description: "CBOM dashboard",
    },
    navGroups: [
      {
        title: "Workspace",
        defaultOpen: true,
        items: [
          { label: NAV_LABEL.dashboard, icon: LayoutDashboard, href: DASHBOARD_PATH.dashboard },
          { label: NAV_LABEL.projects, icon: FolderKanban, href: DASHBOARD_PATH.projects },
          {
            label: NAV_LABEL.import,
            icon: FileJson,
            href: DASHBOARD_PATH.import,
            disabled: scopedDisabled,
          },
          {
            label: NAV_LABEL["api-keys"],
            icon: KeyRound,
            href: DASHBOARD_PATH["api-keys"],
            disabled: scopedDisabled,
          },
        ],
      },
    ],
    footerGroup: { title: "", items: [] },
  };
}

export function shellUser(username: string): NonNullable<SidebarData["user"]> {
  return {
    name: username,
    email: "local workspace",
    avatar: "",
  };
}
