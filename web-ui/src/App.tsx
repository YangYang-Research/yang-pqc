import { useCallback, useEffect, useMemo, useState } from "react";
import { Navigate, Route, Routes, useLocation, useNavigate } from "react-router-dom";
import { ApplicationShell1 } from "@/components/application-shell1";
import { ActiveProjectSelect } from "@/components/active-project-select";
import { ApiKeysPanel } from "@/components/api-keys-panel";
import { ImportPanel } from "@/components/import-panel";
import { LoginView } from "@/components/login-view";
import { DashboardView } from "@/components/dashboard-view";
import { ProjectScansPanel } from "@/components/project-scans-panel";
import { ScanDetailPanel } from "@/components/scan-detail-panel";
import { ProjectsPanel } from "@/components/projects-panel";
import { WorkspaceScansPanel } from "@/components/workspace-scans-panel";
import { WorkspaceFindingsPanel } from "@/components/workspace-findings-panel";
import { PoliciesPanel } from "@/components/policies-panel";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Skeleton } from "@/components/ui/skeleton";
import {
  NAV_LABEL,
  TAB_BY_LABEL,
  buildSidebarData,
  shellUser,
} from "@/lib/sidebar-data";
import { pathnameForTab, tabFromPathname } from "@/lib/dashboard-nav";
import { projectIdFromRoute } from "@/lib/project-paths";
import { api, type ApiKeyRow, type ProjectRow, type ServerRuntime } from "@/lib/api";
import { loadStoredProjectId, storeProjectId } from "@/lib/project-storage";
import {
  ChangePasswordDialog,
  type AuthProfile,
} from "@/components/change-password-dialog";
import { UsersPanel } from "@/components/users-panel";
import { DebugRoleSwitch } from "@/components/debug-role-switch";
import {
  clearDebugRoleOverride,
  loadStoredDebugRole,
  setDebugRoleHeaderEnabled,
  setDebugRoleOverride,
} from "@/lib/debug-role";
import {
  canAccessApiKeys,
  canAccessUserAdmin,
  canWriteWorkspace,
  type WorkspaceRole,
} from "@/lib/workspace-role";

function DashboardShell({
  auth,
  debugRoleSwitch,
  appVersion,
  onAuthChange,
  onLoggedOut,
}: {
  auth: AuthProfile;
  debugRoleSwitch: boolean;
  appVersion: string | null;
  onAuthChange: (profile: AuthProfile) => void;
  onLoggedOut: () => void;
}) {
  const username = auth.username;
  const canWrite = canWriteWorkspace(auth.role);
  const location = useLocation();
  const navigate = useNavigate();
  const tab = tabFromPathname(location.pathname) ?? "dashboard";
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [passwordOpen, setPasswordOpen] = useState(false);
  const [passwordForced, setPasswordForced] = useState(auth.must_change_password);

  useEffect(() => {
    if (auth.must_change_password) {
      setPasswordForced(true);
      setPasswordOpen(true);
    }
  }, [auth.must_change_password]);

  const sidebarData = useMemo(
    () => ({
      ...buildSidebarData(projects.length > 0, auth.role, appVersion),
      user: shellUser(username, auth.role),
    }),
    [appVersion, auth.role, projects.length, username],
  );

  const activeLabel = NAV_LABEL[tab];
  const projectScoped =
    tab !== "projects" &&
    tab !== "dashboard" &&
    tab !== "scans" &&
    tab !== "findings" &&
    tab !== "policies" &&
    tab !== "api-keys" &&
    tab !== "users";
  const showHeaderProjectSelect = projectScoped && tab !== "import";

  const refreshProjects = useCallback(async () => {
    const data = await api<{ projects: ProjectRow[] }>("/api/projects");
    setProjects(data.projects);
    if (data.projects.length === 0) {
      setProjectId(null);
      return;
    }
    setProjectId((current) => {
      const stored = loadStoredProjectId();
      if (stored && data.projects.some((p) => p.id === stored)) return stored;
      if (current && data.projects.some((p) => p.id === current)) return current;
      return data.projects[0]!.id;
    });
  }, []);

  const refreshKeys = useCallback(async () => {
    const data = await api<{ keys: ApiKeyRow[] }>("/api/api-keys");
    setKeys(data.keys);
  }, []);

  useEffect(() => {
    refreshProjects().catch((e) => setError(e.message));
    if (canAccessApiKeys(auth.role)) {
      refreshKeys().catch(() => {});
    }
  }, [auth.role, refreshProjects, refreshKeys]);

  useEffect(() => {
    if (projectId) storeProjectId(projectId);
  }, [projectId]);

  const routeProjectId = projectIdFromRoute(location.pathname);
  useEffect(() => {
    if (routeProjectId) setProjectId(routeProjectId);
  }, [routeProjectId]);

  return (
    <>
    <ApplicationShell1
      data={sidebarData}
      active={activeLabel}
      onNavigate={(label) => {
        const next = TAB_BY_LABEL[label];
        if (next) navigate(pathnameForTab(next));
      }}
      onAccount={() => {
        setPasswordForced(false);
        setPasswordOpen(true);
      }}
      onLogout={() =>
        api("/api/auth/logout", { method: "POST" }).then(() => {
          clearDebugRoleOverride();
          onLoggedOut();
          navigate("/", { replace: true });
        })
      }
      headerExtra={
        debugRoleSwitch || showHeaderProjectSelect ? (
          <>
            {debugRoleSwitch ? (
              <DebugRoleSwitch
                role={auth.role}
                onRole={(role: WorkspaceRole) => {
                  setDebugRoleOverride(role);
                  onAuthChange({ ...auth, role });
                }}
              />
            ) : null}
            {showHeaderProjectSelect ? (
              <ActiveProjectSelect
                projects={projects}
                projectId={projectId}
                onProjectId={setProjectId}
              />
            ) : null}
          </>
        ) : null
      }
    >
      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <Routes>
        <Route path="/" element={<DashboardView />} />
        <Route
          path="/projects"
          element={
            <ProjectsPanel
              projects={projects}
              onRefresh={refreshProjects}
              readOnly={!canWrite}
            />
          }
        />
        <Route
          path="/scans"
          element={
            <WorkspaceScansPanel projects={projects} readOnly={!canWrite} />
          }
        />
        <Route
          path="/findings"
          element={<WorkspaceFindingsPanel projects={projects} role={auth.role} />}
        />
        <Route path="/policies" element={<PoliciesPanel />} />
        <Route
          path="/projects/:projectId/scan/:scanId"
          element={<ScanDetailPanel projects={projects} readOnly={!canWrite} />}
        />
        <Route
          path="/projects/:projectId"
          element={
            <ProjectScansPanel
              projects={projects}
              onProjectsChange={refreshProjects}
              readOnly={!canWrite}
            />
          }
        />
        <Route
          path="/import"
          element={
            !canWrite ? (
              <Navigate to="/" replace />
            ) : projects.length > 0 && projectId ? (
              <ImportPanel
                projects={projects}
                projectId={projectId}
                onProjectIdChange={setProjectId}
                onImported={() => {
                  void refreshProjects();
                }}
              />
            ) : (
              <Alert>
                <AlertTitle>No project</AlertTitle>
                <AlertDescription>Create a project before importing CBOM JSON.</AlertDescription>
              </Alert>
            )
          }
        />
        <Route
          path="/users"
          element={
            canAccessUserAdmin(auth.role) ? (
              <UsersPanel />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route
          path="/api-key"
          element={
            canAccessApiKeys(auth.role) ? (
              <ApiKeysPanel keys={keys} onChange={refreshKeys} />
            ) : (
              <Navigate to="/" replace />
            )
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ApplicationShell1>
    <ChangePasswordDialog
      open={passwordOpen}
      onOpenChange={setPasswordOpen}
      forced={passwordForced}
      onSuccess={(profile) => {
        onAuthChange(profile);
        setPasswordForced(false);
      }}
    />
    </>
  );
}

export function App() {
  const [auth, setAuth] = useState<AuthProfile | null>(null);
  const [debugRoleSwitch, setDebugRoleSwitch] = useState(false);
  const [appVersion, setAppVersion] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        let debug = false;
        try {
          const runtime = await api<ServerRuntime>("/api/server/runtime");
          debug = runtime.debugRoleSwitch === true;
          if (!cancelled && typeof runtime.version === "string" && runtime.version) {
            setAppVersion(runtime.version);
          }
        } catch {
          debug = false;
        }
        if (!cancelled) setDebugRoleSwitch(debug);
        setDebugRoleHeaderEnabled(debug);
        if (debug) {
          const stored = loadStoredDebugRole();
          if (stored) setDebugRoleOverride(stored);
        } else {
          clearDebugRoleOverride();
        }
        const profile = await api<AuthProfile>("/api/auth/me");
        if (!cancelled) setAuth(profile);
      } catch {
        if (!cancelled) setAuth(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-svh flex-col gap-4 p-8">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!auth) {
    return (
      <LoginView
        onOk={(profile) => {
          setAuth(profile);
          const path = location.pathname.replace(/\/+$/, "") || "/";
          navigate(tabFromPathname(path) !== null ? path : "/", { replace: true });
        }}
      />
    );
  }

  return (
    <DashboardShell
      auth={auth}
      debugRoleSwitch={debugRoleSwitch}
      appVersion={appVersion}
      onAuthChange={setAuth}
      onLoggedOut={() => {
        clearDebugRoleOverride();
        setAuth(null);
      }}
    />
  );
}