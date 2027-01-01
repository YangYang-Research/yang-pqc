import {
  FileJson,
  FolderKanban,
  KeyRound,
  LayoutDashboard,
  ListTree,
  ScanSearch,
  Shield,
  Users,
} from "lucide-react";
import type { SidebarData } from "@/components/application-shell1";
import { DASHBOARD_PATH, type DashboardTab } from "@/lib/dashboard-nav";
import {
  canAccessApiKeys,
  canAccessUserAdmin,
  canWriteWorkspace,
  WORKSPACE_ROLE_LABEL,
  type WorkspaceRole,
} from "@/lib/workspace-role";

export const NAV_LABEL: Record<DashboardTab, string> = {
  dashboard: "Dashboard",
  projects: "Projects",
  scans: "Scans",
  findings: "Findings",
  policies: "Policies",
  import: "Import",
  users: "Users",
  "api-keys": "API keys",
};

export const TAB_BY_LABEL: Record<string, DashboardTab> = {
  Dashboard: "dashboard",
  Projects: "projects",
  Scans: "scans",
  Findings: "findings",
  Policies: "policies",
  Import: "import",
  Users: "users",
  "API keys": "api-keys",
};

export function buildSidebarData(
  hasProject: boolean,
  role: WorkspaceRole,
  version?: string | null,
): SidebarData {
  const scopedDisabled = !hasProject;
  const canWrite = canWriteWorkspace(role);
  const items = [
    { label: NAV_LABEL.dashboard, icon: LayoutDashboard, href: DASHBOARD_PATH.dashboard },
    { label: NAV_LABEL.projects, icon: FolderKanban, href: DASHBOARD_PATH.projects },
    { label: NAV_LABEL.scans, icon: ScanSearch, href: DASHBOARD_PATH.scans },
    { label: NAV_LABEL.findings, icon: ListTree, href: DASHBOARD_PATH.findings },
    { label: NAV_LABEL.policies, icon: Shield, href: DASHBOARD_PATH.policies },
  ];
  if (canWrite) {
    items.push({
      label: NAV_LABEL.import,
      icon: FileJson,
      href: DASHBOARD_PATH.import,
      disabled: scopedDisabled,
    });
  }
  if (canAccessApiKeys(role)) {
    items.push({
      label: NAV_LABEL["api-keys"],
      icon: KeyRound,
      href: DASHBOARD_PATH["api-keys"],
    });
  }

  const navGroups: SidebarData["navGroups"] = [
    {
      title: "Workspace",
      defaultOpen: true,
      items,
    },
  ];

  if (canAccessUserAdmin(role)) {
    navGroups.push({
      title: "Management",
      defaultOpen: true,
      items: [
        {
          label: NAV_LABEL.users,
          icon: Users,
          href: DASHBOARD_PATH.users,
        },
      ],
    });
  }

  return {
    logo: {
      src: "",
      alt: "yang-pqc",
      title: "yang-pqc",
      description: "CBOM dashboard",
      version: version ?? undefined,
    },
    navGroups,
    footerGroup: { title: "", items: [] },
  };
}

export function shellUser(username: string, role: WorkspaceRole): NonNullable<SidebarData["user"]> {
  return {
    name: username,
    email: WORKSPACE_ROLE_LABEL[role],
    avatar: "",
  };
}
