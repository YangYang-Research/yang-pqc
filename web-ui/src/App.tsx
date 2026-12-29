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
import { api, type ApiKeyRow, type ProjectRow } from "@/lib/api";
import { loadStoredProjectId, storeProjectId } from "@/lib/project-storage";

function DashboardShell({
  username,
  onLoggedOut,
}: {
  username: string;
  onLoggedOut: () => void;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const tab = tabFromPathname(location.pathname) ?? "dashboard";
  const [projects, setProjects] = useState<ProjectRow[]>([]);
  const [projectId, setProjectId] = useState<string | null>(null);
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === projectId) ?? null,
    [projects, projectId],
  );

  const sidebarData = useMemo(
    () => ({
      ...buildSidebarData(projects.length > 0),
      user: shellUser(username),
    }),
    [projects.length, username],
  );

  const activeLabel = NAV_LABEL[tab];
  const projectScoped = tab !== "projects" && tab !== "dashboard";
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
    refreshKeys().catch(() => {});
  }, [refreshProjects, refreshKeys]);

  useEffect(() => {
    if (projectId) storeProjectId(projectId);
  }, [projectId]);

  const routeProjectId = projectIdFromRoute(location.pathname);
  useEffect(() => {
    if (routeProjectId) setProjectId(routeProjectId);
  }, [routeProjectId]);

  return (
    <ApplicationShell1
      data={sidebarData}
      active={activeLabel}
      onNavigate={(label) => {
        const next = TAB_BY_LABEL[label];
        if (next) navigate(pathnameForTab(next));
      }}
      onLogout={() =>
        api("/api/auth/logout", { method: "POST" }).then(() => {
          onLoggedOut();
          navigate("/", { replace: true });
        })
      }
      headerExtra={
        showHeaderProjectSelect ? (
          <ActiveProjectSelect
            projects={projects}
            projectId={projectId}
            onProjectId={setProjectId}
          />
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
          element={<ProjectsPanel projects={projects} onRefresh={refreshProjects} />}
        />
        <Route
          path="/projects/:projectId/scan/:scanId"
          element={<ScanDetailPanel projects={projects} />}
        />
        <Route
          path="/projects/:projectId"
          element={
            <ProjectScansPanel projects={projects} onProjectsChange={refreshProjects} />
          }
        />
        <Route
          path="/import"
          element={
            projects.length > 0 && projectId ? (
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
          path="/api-key"
          element={
            projectId && activeProject ? (
              <ApiKeysPanel
                projectId={projectId}
                projectName={activeProject.name}
                keys={keys}
                onChange={refreshKeys}
              />
            ) : (
              <Alert>
                <AlertTitle>No project</AlertTitle>
                <AlertDescription>Create a project before adding API keys.</AlertDescription>
              </Alert>
            )
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </ApplicationShell1>
  );
}

export function App() {
  const [user, setUser] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => {
    api<{ username: string }>("/api/auth/me")
      .then((d) => setUser(d.username))
      .catch(() => setUser(null))
      .finally(() => setLoading(false));
  }, []);

  if (loading) {
    return (
      <div className="flex min-h-svh flex-col gap-4 p-8">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (!user) {
    return (
      <LoginView
        onOk={(u) => {
          setUser(u);
          const path = location.pathname.replace(/\/+$/, "") || "/";
          navigate(tabFromPathname(path) !== null ? path : "/", { replace: true });
        }}
      />
    );
  }

  return (
    <DashboardShell
      username={user}
      onLoggedOut={() => {
        setUser(null);
      }}
    />
  );
}