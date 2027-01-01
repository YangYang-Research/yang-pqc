import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createReadStream, existsSync, readFileSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { packageRoot } from "../paths.js";
import { openWebDb, webDbPath } from "./db.js";
import {
  type WebServerRuntime,
  publicRuntimePayload,
  resolveWebServerRuntime,
} from "./web-server-runtime.js";
import { parseDebugRoleHeader, resolveRequestRole } from "./debug-role.js";
import { generateApiKey, hashApiKey, randomId, verifyPassword } from "./crypto-util.js";
import {
  changeLocalUserPassword,
  createLocalUser,
  getLocalUserAuth,
  getUserRole,
  listLocalUsers,
  updateLocalUserRole,
  type LocalUserAuth,
} from "./local-users.js";
import {
  canAccessApiKeys,
  canAccessUserAdmin,
  canWriteWorkspace,
  parseWorkspaceRole,
  type WorkspaceRole,
} from "./workspace-role.js";
import {
  isFindingWorkflowStatus,
  updateFindingWorkflow,
} from "./finding-status.js";
import type { FindingWorkflowPatchBody } from "./finding-workflow-detail.js";
import { deleteReportFinding } from "./finding-delete.js";
import { importScanResultJson, verifyImportScanResultJson } from "./import-cbom.js";
import { pickNewVersionOfScan, pickProjectId, readMultipartForm } from "./multipart.js";
import {
  createProject,
  deleteProject,
  listProjects,
  requireProjectId,
  updateProject,
} from "./projects.js";
import { parseScanTargetJson } from "../scan-target.js";
import { listPolicyPacksForDashboard, readPolicyPackDetail } from "./policies.js";
import { portfolioDashboardSummary } from "./dashboard-summary.js";
import { listWorkspaceFindings } from "./portfolio-finding-dedup.js";
import {
  byPriorityFromSummaryJson,
  quantumReadinessScoreFromSummaryJson,
} from "./report-summary.js";
import {
  deleteScanSeries,
  deleteScanSeriesByReportId,
  deleteSingleReportVersion,
  listProjectScanSeriesHeads,
  listSeriesVersions,
  updateReportDisplayName,
  seriesRootPolicyPack,
} from "./scan-series.js";
import {
  baselineDownloadFilename,
  buildReportBaselineFile,
} from "./report-baseline.js";
import { severityCountsByReportIds } from "./severity-counts.js";

const SESSION_COOKIE = "ypqc_session";
const SESSION_DAYS = 14;

function packageVersion(): string {
  try {
    const pkg = JSON.parse(readFileSync(join(packageRoot(), "package.json"), "utf8")) as {
      version?: string;
    };
    return typeof pkg.version === "string" && pkg.version ? pkg.version : "0.0.0";
  } catch {
    return "0.0.0";
  }
}

function staticRoot(): string {
  return join(packageRoot(), "dist", "web-ui");
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(text),
  });
  res.end(text);
}

function sendJsonDownload(
  res: ServerResponse,
  filename: string,
  body: unknown,
): void {
  const text = `${JSON.stringify(body, null, 2)}\n`;
  res.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Disposition": `attachment; filename="${filename}"`,
    "Content-Length": Buffer.byteLength(text),
  });
  res.end(text);
}

async function readBody(req: IncomingMessage, limit = 32 * 1024 * 1024): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    size += buf.length;
    if (size > limit) throw new Error("Request body too large");
    chunks.push(buf);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function parseCookies(req: IncomingMessage): Record<string, string> {
  const raw = req.headers.cookie ?? "";
  const out: Record<string, string> = {};
  for (const part of raw.split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

function forbid(res: ServerResponse, status: number, error: string): true {
  sendJson(res, status, { error });
  return true;
}

function requestRole(
  db: DatabaseSync,
  uid: string,
  req: IncomingMessage,
  runtime: WebServerRuntime,
): WorkspaceRole | null {
  return resolveRequestRole(getUserRole(db, uid), req, runtime);
}

function authProfileForRequest(
  db: DatabaseSync,
  uid: string,
  req: IncomingMessage,
  runtime: WebServerRuntime,
): LocalUserAuth | null {
  const user = getLocalUserAuth(db, uid);
  if (!user) return null;
  const role = requestRole(db, uid, req, runtime);
  return role ? { ...user, role } : user;
}

function sessionMayWrite(
  db: DatabaseSync,
  uid: string,
  req: IncomingMessage,
  res: ServerResponse,
  runtime: WebServerRuntime,
): boolean {
  const role = requestRole(db, uid, req, runtime);
  if (!role) {
    forbid(res, 401, "Unauthorized");
    return false;
  }
  if (!canWriteWorkspace(role)) {
    forbid(res, 403, "Read-only access");
    return false;
  }
  return true;
}

function sessionUserId(db: DatabaseSync, req: IncomingMessage): string | null {
  const sid = parseCookies(req)[SESSION_COOKIE];
  if (!sid) return null;
  const row = db
    .prepare(
      "SELECT user_id FROM ypqc_sessions WHERE id = ? AND expires_at > datetime('now') LIMIT 1",
    )
    .get(sid) as { user_id: string } | undefined;
  return row?.user_id ?? null;
}

function setSessionCookie(res: ServerResponse, sessionId: string): void {
  const maxAge = SESSION_DAYS * 86400;
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=${encodeURIComponent(sessionId)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}`,
  );
}

function clearSessionCookie(res: ServerResponse): void {
  res.setHeader(
    "Set-Cookie",
    `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`,
  );
}

function authenticateApiKey(
  db: DatabaseSync,
  req: IncomingMessage,
): { id: string; project_id: string | null } | null {
  const auth = req.headers.authorization ?? "";
  const m = /^Bearer\s+(.+)$/i.exec(auth);
  if (!m) return null;
  const hash = hashApiKey(m[1]!.trim());
  const row = db
    .prepare(
      "SELECT id, project_id FROM ypqc_api_keys WHERE key_hash = ? LIMIT 1",
    )
    .get(hash) as { id: string; project_id: string | null } | undefined;
  if (!row) return null;
  db.prepare("UPDATE ypqc_api_keys SET last_used_at = datetime('now') WHERE id = ?").run(row.id);
  return row;
}

function mapReportListRows(
  db: DatabaseSync,
  rows: ({ id: string; summary_json: unknown } & Record<string, unknown>)[],
) {
  const severityByReport = severityCountsByReportIds(
    db,
    rows.map((r) => r.id),
  );
  return rows.map((row) => {
    const { summary_json, ...rest } = row;
    return {
      ...rest,
      severity_counts: severityByReport.get(row.id) ?? {},
      quantum_readiness_score: quantumReadinessScoreFromSummaryJson(summary_json),
      by_priority: byPriorityFromSummaryJson(summary_json),
    };
  });
}

function listReports(db: DatabaseSync, projectId?: string | null) {
  const pid = projectId?.trim();
  if (pid) {
    const seriesRows = listProjectScanSeriesHeads(db, pid);
    return mapReportListRows(
      db,
      seriesRows.map((row) => ({ ...row })) as ({
        id: string;
        summary_json: unknown;
      } & Record<string, unknown>)[],
    );
  }
  const rows = db
    .prepare(
      `SELECT r.id, r.project_id, p.name AS project_name, r.scan_series_id, r.scan_version, r.display_name,
              r.scanned_at, r.policy_pack, r.findings_count, r.import_source, r.created_at, r.scan_target_json,
              r.summary_json
       FROM ypqc_cbom_reports r
       INNER JOIN ypqc_projects p ON p.id = r.project_id
       ORDER BY r.created_at DESC`,
    )
    .all() as { id: string }[];
  return mapReportListRows(
    db,
    rows as ({ id: string; summary_json: unknown } & Record<string, unknown>)[],
  );
}

function reportRowForApi(row: Record<string, unknown>): Record<string, unknown> {
  const { scan_target_json, summary_json, ...rest } = row;
  const target = parseScanTargetJson(
    typeof scan_target_json === "string" ? scan_target_json : undefined,
  );
  return {
    ...rest,
    target,
    quantum_readiness_score: quantumReadinessScoreFromSummaryJson(summary_json),
  };
}

function getReport(db: DatabaseSync, id: string) {
  const report = db
    .prepare(
      `SELECT id, project_id, scan_series_id, scan_version, display_name, scanned_at, policy_pack, findings_count, summary_json,
              scan_target_json, tool_name, tool_version, duration_ms, import_source, created_at
       FROM ypqc_cbom_reports WHERE id = ?`,
    )
    .get(id) as Record<string, unknown> | undefined;
  if (!report) return null;
  const findings = db
    .prepare(
      `SELECT finding_id, rule_id, severity, priority, status, pqc_label, location_json, source,
              algorithm, policy_violations_json, recommended_json,
              post_quantum_impact, nist_status, notes, role, fingerprint, detail_json
       FROM ypqc_cbom_findings WHERE report_id = ?
       ORDER BY
         CASE priority
           WHEN 'P1' THEN 0 WHEN 'P2' THEN 1 WHEN 'P3' THEN 2 WHEN 'P4' THEN 3 WHEN 'P5' THEN 4
           ELSE 5
         END,
         CASE severity
           WHEN 'critical' THEN 0 WHEN 'high' THEN 1 WHEN 'medium' THEN 2 WHEN 'low' THEN 3
           WHEN 'info' THEN 4 WHEN 'none' THEN 4 ELSE 6
         END,
         rule_id ASC
       LIMIT 5000`,
    )
    .all(id);
  const scanSeriesId = String(report.scan_series_id ?? "");
  const series_versions =
    scanSeriesId.length > 0 ? listSeriesVersions(db, scanSeriesId) : [];
  const series_root_policy_pack =
    scanSeriesId.length > 0 ? seriesRootPolicyPack(db, scanSeriesId) : null;
  return { report: reportRowForApi(report), findings, series_versions, series_root_policy_pack };
}

async function handleApi(
  db: DatabaseSync,
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  runtime: WebServerRuntime,
): Promise<boolean> {
  const path = url.pathname;

  if (req.method === "GET" && path === "/api/server/runtime") {
    sendJson(res, 200, { ...publicRuntimePayload(runtime), version: packageVersion() });
    return true;
  }

  if (runtime.allowDebugRoleHeader && parseDebugRoleHeader(req) === "invalid") {
    sendJson(res, 400, { error: "Invalid x-role" });
    return true;
  }

  if (req.method === "POST" && path === "/api/auth/login") {
    const body = JSON.parse(await readBody(req, 65536)) as { username?: string; password?: string };
    const row = db
      .prepare(
        "SELECT id, password_hash FROM ypqc_local_users WHERE username = ? LIMIT 1",
      )
      .get(body.username ?? "") as { id: string; password_hash: string } | undefined;
    if (!row || !verifyPassword(body.password ?? "", row.password_hash)) {
      sendJson(res, 401, { error: "Invalid credentials" });
      return true;
    }
    const sid = randomId();
    db.prepare(
      "INSERT INTO ypqc_sessions (id, user_id, expires_at) VALUES (?, ?, datetime('now', ?))",
    ).run(sid, row.id, `+${SESSION_DAYS} days`);
    setSessionCookie(res, sid);
    const profile = authProfileForRequest(db, row.id, req, runtime);
    sendJson(res, 200, { ok: true, ...(profile ?? { username: body.username ?? "", must_change_password: false, role: "viewer" as const }) });
    return true;
  }

  if (req.method === "POST" && path === "/api/auth/logout") {
    const sid = parseCookies(req)[SESSION_COOKIE];
    if (sid) db.prepare("DELETE FROM ypqc_sessions WHERE id = ?").run(sid);
    clearSessionCookie(res);
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === "GET" && path === "/api/auth/me") {
    const uid = sessionUserId(db, req);
    if (!uid) {
      sendJson(res, 401, { error: "Unauthorized" });
      return true;
    }
    const user = authProfileForRequest(db, uid, req, runtime);
    if (!user) {
      sendJson(res, 401, { error: "Unauthorized" });
      return true;
    }
    sendJson(res, 200, user);
    return true;
  }

  if (req.method === "POST" && path === "/api/auth/change-password") {
    const uid = sessionUserId(db, req);
    if (!uid) {
      sendJson(res, 401, { error: "Unauthorized" });
      return true;
    }
    const body = JSON.parse(await readBody(req, 65536)) as {
      currentPassword?: string;
      newPassword?: string;
    };
    try {
      changeLocalUserPassword(db, uid, {
        currentPassword: body.currentPassword,
        newPassword: body.newPassword ?? "",
      });
      const user = authProfileForRequest(db, uid, req, runtime);
      sendJson(res, 200, { ok: true, ...(user ?? {}) });
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return true;
  }

  if (req.method === "POST" && (path === "/api/v1/import" || path === "/api/v1/cbom/import")) {
    const key = authenticateApiKey(db, req);
    if (!key) {
      sendJson(res, 401, { error: "Invalid or missing API key (Authorization: Bearer ypqc_…)" });
      return true;
    }
    const nameParam = url.searchParams.get("name") ?? undefined;
    try {
      let raw: string;
      let projectParam: string | null | undefined =
        url.searchParams.get("project_id") ?? key.project_id;
      let displayName = nameParam;

      if (path === "/api/v1/import") {
        const form = await readMultipartForm(req);
        const fromField = pickProjectId(form.fields);
        projectParam = fromField ?? projectParam;
        const upload = form.files.file ?? form.files.File;
        if (!projectParam) {
          sendJson(res, 400, { error: "projectId is required (form field)" });
          return true;
        }
        if (!upload) {
          sendJson(res, 400, { error: 'file is required (multipart field name "file")' });
          return true;
        }
        raw = upload.data.toString("utf8");
        if (!displayName && upload.filename) {
          displayName = upload.filename.replace(/\.json$/i, "").trim() || undefined;
        }
        const newVersionOfScan = pickNewVersionOfScan(form.fields);
        const result = importScanResultJson(db, raw, "api", {
          displayName,
          projectId: projectParam,
          newVersionOfScan,
        });
        sendJson(res, result.duplicate ? 200 : 201, result);
        return true;
      } else {
        raw = await readBody(req);
      }

      const result = importScanResultJson(db, raw, "api", {
        displayName,
        projectId: projectParam,
      });
      sendJson(res, result.duplicate ? 200 : 201, result);
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return true;
  }

  const uid = sessionUserId(db, req);
  if (!uid) {
    sendJson(res, 401, { error: "Unauthorized" });
    return true;
  }

  if (req.method === "GET" && path === "/api/dashboard/summary") {
    sendJson(res, 200, { summary: portfolioDashboardSummary(db) });
    return true;
  }

  if (req.method === "GET" && path === "/api/findings") {
    sendJson(res, 200, { findings: listWorkspaceFindings(db) });
    return true;
  }

  if (req.method === "GET" && path === "/api/projects") {
    sendJson(res, 200, { projects: listProjects(db) });
    return true;
  }

  if (req.method === "GET" && path === "/api/policies") {
    sendJson(res, 200, listPolicyPacksForDashboard());
    return true;
  }

  if (req.method === "GET" && path.startsWith("/api/policies/")) {
    const packId = decodeURIComponent(path.slice("/api/policies/".length));
    if (!packId || packId.includes("/")) {
      sendJson(res, 400, { error: "Invalid policy id" });
      return true;
    }
    try {
      sendJson(res, 200, readPolicyPackDetail(packId));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      sendJson(res, message === "Policy pack not found" ? 404 : 400, { error: message });
    }
    return true;
  }

  if (req.method === "POST" && path === "/api/projects") {
    if (!sessionMayWrite(db, uid, req, res, runtime)) return true;
    const body = JSON.parse(await readBody(req, 65536)) as {
      name?: string;
      description?: string;
    };
    try {
      const project = createProject(db, body.name ?? "", body.description);
      sendJson(res, 201, { project });
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return true;
  }

  if (req.method === "PATCH" && path.startsWith("/api/projects/")) {
    if (!sessionMayWrite(db, uid, req, res, runtime)) return true;
    const id = path.slice("/api/projects/".length);
    if (!id || id.includes("/")) {
      sendJson(res, 400, { error: "Invalid project id" });
      return true;
    }
    const body = JSON.parse(await readBody(req, 65536)) as {
      name?: string;
      description?: string;
    };
    try {
      updateProject(db, id, body.name ?? "", body.description);
      sendJson(res, 200, { ok: true });
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return true;
  }

  if (req.method === "DELETE" && path.startsWith("/api/projects/")) {
    if (!sessionMayWrite(db, uid, req, res, runtime)) return true;
    const id = path.slice("/api/projects/".length);
    if (!id || id.includes("/")) {
      sendJson(res, 400, { error: "Invalid project id" });
      return true;
    }
    if (!deleteProject(db, id)) {
      sendJson(res, 404, { error: "Not found" });
      return true;
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  if (req.method === "GET" && path === "/api/reports") {
    const projectId = url.searchParams.get("project_id");
    sendJson(res, 200, { reports: listReports(db, projectId) });
    return true;
  }

  if (req.method === "DELETE" && path.startsWith("/api/scan-series/")) {
    if (!sessionMayWrite(db, uid, req, res, runtime)) return true;
    let seriesId = path.slice("/api/scan-series/".length);
    try {
      seriesId = decodeURIComponent(seriesId);
    } catch {
      sendJson(res, 400, { error: "Invalid scan series id" });
      return true;
    }
    const projectId = url.searchParams.get("project_id")?.trim();
    if (!seriesId || seriesId.includes("/")) {
      sendJson(res, 400, { error: "Invalid scan series id" });
      return true;
    }
    let changes = 0;
    if (projectId) {
      changes = deleteScanSeries(db, projectId, seriesId);
    } else {
      const row = db
        .prepare(
          `SELECT project_id FROM ypqc_cbom_reports WHERE scan_series_id = ? LIMIT 1`,
        )
        .get(seriesId) as { project_id: string } | undefined;
      if (row?.project_id) {
        changes = deleteScanSeries(db, row.project_id, seriesId);
      }
    }
    if (changes === 0) {
      sendJson(res, 404, { error: "Not found" });
      return true;
    }
    sendJson(res, 200, { ok: true, deletedReports: changes });
    return true;
  }

  if (req.method === "DELETE" && path.startsWith("/api/reports/")) {
    if (!sessionMayWrite(db, uid, req, res, runtime)) return true;
    let id = path.slice("/api/reports/".length);
    try {
      id = decodeURIComponent(id);
    } catch {
      sendJson(res, 400, { error: "Invalid report id" });
      return true;
    }
    if (!id || id.includes("/")) {
      sendJson(res, 400, { error: "Invalid report id" });
      return true;
    }
    const scope = url.searchParams.get("scope");
    try {
      if (scope === "version") {
        const result = deleteSingleReportVersion(db, id);
        if (result.deletedReports === 0) {
          sendJson(res, 404, { error: "Not found" });
          return true;
        }
        sendJson(res, 200, { ok: true, ...result });
        return true;
      }
      const changes = deleteScanSeriesByReportId(db, id);
      if (changes === 0) {
        sendJson(res, 404, { error: "Not found" });
        return true;
      }
      sendJson(res, 200, { ok: true, deletedReports: changes, seriesRemoved: true });
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return true;
  }

  const reportIdPatchMatch = path.match(/^\/api\/reports\/([^/]+)$/);
  if (req.method === "PATCH" && reportIdPatchMatch) {
    if (!sessionMayWrite(db, uid, req, res, runtime)) return true;
    const reportId = reportIdPatchMatch[1]!;
    let body: { display_name?: string };
    try {
      body = JSON.parse(await readBody(req, 65536)) as { display_name?: string };
    } catch {
      sendJson(res, 400, { error: "Invalid JSON" });
      return true;
    }
    const displayName = body.display_name?.trim() ?? "";
    if (!displayName) {
      sendJson(res, 400, { error: "display_name is required" });
      return true;
    }
    const updated = updateReportDisplayName(db, reportId, displayName);
    if (!updated) {
      sendJson(res, 404, { error: "Not found" });
      return true;
    }
    sendJson(res, 200, updated);
    return true;
  }

  const reportFindingMatch = path.match(/^\/api\/reports\/([^/]+)\/findings\/([^/]+)$/);
  if (req.method === "DELETE" && reportFindingMatch) {
    if (!sessionMayWrite(db, uid, req, res, runtime)) return true;
    const reportId = reportFindingMatch[1]!;
    const findingId = reportFindingMatch[2]!;
    const reportExists = db
      .prepare("SELECT id FROM ypqc_cbom_reports WHERE id = ?")
      .get(reportId);
    if (!reportExists) {
      sendJson(res, 404, { error: "Report not found" });
      return true;
    }
    const deleted = deleteReportFinding(db, reportId, findingId);
    if (!deleted) {
      sendJson(res, 404, { error: "Finding not found" });
      return true;
    }
    sendJson(res, 200, { finding_id: findingId, deleted: true });
    return true;
  }

  if (req.method === "PATCH" && reportFindingMatch) {
    if (!sessionMayWrite(db, uid, req, res, runtime)) return true;
    const reportId = reportFindingMatch[1]!;
    const findingId = reportFindingMatch[2]!;
    const body = JSON.parse(await readBody(req, 65536)) as {
      status?: string;
      workflow_note?: string | null;
      accepted_risk_expires_at?: string | null;
    };
    const status = body.status?.trim() ?? "";
    if (!isFindingWorkflowStatus(status)) {
      sendJson(res, 400, { error: "Invalid status" });
      return true;
    }
    const reportExists = db
      .prepare("SELECT id FROM ypqc_cbom_reports WHERE id = ?")
      .get(reportId);
    if (!reportExists) {
      sendJson(res, 404, { error: "Report not found" });
      return true;
    }
    const patch: FindingWorkflowPatchBody = { status };
    if ("workflow_note" in body) patch.workflow_note = body.workflow_note;
    if ("accepted_risk_expires_at" in body) {
      patch.accepted_risk_expires_at = body.accepted_risk_expires_at;
    }
    const updated = updateFindingWorkflow(db, reportId, findingId, patch);
    if (!updated) {
      sendJson(res, 404, { error: "Finding not found" });
      return true;
    }
    const row = db
      .prepare(
        `SELECT status, detail_json FROM ypqc_cbom_findings WHERE report_id = ? AND finding_id = ?`,
      )
      .get(reportId, findingId) as { status: string; detail_json: string | null };
    sendJson(res, 200, {
      finding_id: findingId,
      status: row.status,
      detail_json: row.detail_json,
    });
    return true;
  }

  if (req.method === "GET" && path.startsWith("/api/reports/") && path.endsWith("/baseline")) {
    const id = path.slice("/api/reports/".length, -"/baseline".length);
    if (!id || id.includes("/")) {
      sendJson(res, 404, { error: "Not found" });
      return true;
    }
    const meta = db
      .prepare("SELECT display_name FROM ypqc_cbom_reports WHERE id = ? LIMIT 1")
      .get(id) as { display_name: string } | undefined;
    if (!meta) {
      sendJson(res, 404, { error: "Not found" });
      return true;
    }
    try {
      const file = buildReportBaselineFile(db, id);
      sendJsonDownload(res, baselineDownloadFilename(meta.display_name), file);
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return true;
  }

  if (req.method === "GET" && path.startsWith("/api/reports/")) {
    const id = path.slice("/api/reports/".length);
    if (id.includes("/")) {
      sendJson(res, 404, { error: "Not found" });
      return true;
    }
    const doc = getReport(db, id);
    if (!doc) {
      sendJson(res, 404, { error: "Not found" });
      return true;
    }
    sendJson(res, 200, doc);
    return true;
  }

  if (req.method === "POST" && path === "/api/imports/cbom/verify") {
    if (!sessionMayWrite(db, uid, req, res, runtime)) return true;
    const raw = await readBody(req);
    const body = JSON.parse(raw || "{}") as {
      json?: string;
      projectId?: string;
      newVersionOfScan?: string;
      newVersionOfReportId?: string;
    };
    const payload = body.json ?? raw;
    const newVersionOfScan =
      body.newVersionOfScan?.trim() || body.newVersionOfReportId?.trim() || undefined;
    try {
      const result = verifyImportScanResultJson(db, payload, {
        projectId: body.projectId,
        newVersionOfScan,
      });
      sendJson(res, 200, result);
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return true;
  }

  if (req.method === "POST" && path === "/api/imports/cbom") {
    if (!sessionMayWrite(db, uid, req, res, runtime)) return true;
    const raw = await readBody(req);
    const body = JSON.parse(raw || "{}") as {
      json?: string;
      displayName?: string;
      projectId?: string;
      newVersionOfScan?: string;
      newVersionOfReportId?: string;
    };
    const payload = body.json ?? raw;
    const newVersionOfScan =
      body.newVersionOfScan?.trim() || body.newVersionOfReportId?.trim() || undefined;
    try {
      const result = importScanResultJson(db, payload, "ui", {
        displayName: body.displayName,
        projectId: body.projectId,
        newVersionOfScan,
      });
      sendJson(res, result.duplicate ? 200 : 201, result);
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return true;
  }

  if (req.method === "GET" && path === "/api/users") {
    const role = requestRole(db, uid, req, runtime);
    if (!role || !canAccessUserAdmin(role)) {
      forbid(res, 403, "Admin only");
      return true;
    }
    sendJson(res, 200, { users: listLocalUsers(db) });
    return true;
  }

  if (req.method === "POST" && path === "/api/users") {
    const role = requestRole(db, uid, req, runtime);
    if (!role || !canAccessUserAdmin(role)) {
      forbid(res, 403, "Admin only");
      return true;
    }
    const body = JSON.parse(await readBody(req, 65536)) as {
      username?: string;
      password?: string;
      role?: string;
    };
    const newRole = parseWorkspaceRole(body.role) ?? "viewer";
    try {
      const user = createLocalUser(db, {
        username: body.username ?? "",
        password: body.password ?? "",
        role: newRole,
      });
      sendJson(res, 201, { user });
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return true;
  }

  if (req.method === "PATCH" && path.startsWith("/api/users/")) {
    const role = requestRole(db, uid, req, runtime);
    if (!role || !canAccessUserAdmin(role)) {
      forbid(res, 403, "Admin only");
      return true;
    }
    const targetId = path.slice("/api/users/".length);
    if (!targetId || targetId.includes("/")) {
      sendJson(res, 400, { error: "Invalid user id" });
      return true;
    }
    const body = JSON.parse(await readBody(req, 65536)) as { role?: string };
    const nextRole = parseWorkspaceRole(body.role);
    if (!nextRole) {
      sendJson(res, 400, { error: "Invalid role" });
      return true;
    }
    try {
      updateLocalUserRole(db, uid, targetId, nextRole);
      sendJson(res, 200, { ok: true });
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return true;
  }

  if (req.method === "GET" && path === "/api/api-keys") {
    const role = requestRole(db, uid, req, runtime);
    if (!role || !canAccessApiKeys(role)) {
      forbid(res, 403, "Admin only");
      return true;
    }
    const keys = db
      .prepare(
        `SELECT k.id, k.name, k.key_prefix, k.project_id, k.created_at, k.last_used_at,
                p.name AS project_name
         FROM ypqc_api_keys k
         LEFT JOIN ypqc_projects p ON p.id = k.project_id
         ORDER BY k.created_at DESC`,
      )
      .all();
    sendJson(res, 200, { keys });
    return true;
  }

  if (req.method === "POST" && path === "/api/api-keys") {
    const role = requestRole(db, uid, req, runtime);
    if (!role || !canAccessApiKeys(role)) {
      forbid(res, 403, "Admin only");
      return true;
    }
    const body = JSON.parse(await readBody(req, 65536)) as {
      name?: string;
      projectId?: string;
    };
    const name = (body.name ?? "API import").trim().slice(0, 128) || "API import";
    let projectId: string | null = null;
    const scoped = body.projectId?.trim();
    if (scoped) {
      try {
        projectId = requireProjectId(db, scoped);
      } catch (err) {
        sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
        return true;
      }
    }
    const { token, prefix, hash } = generateApiKey();
    const id = randomId();
    db.prepare(
      "INSERT INTO ypqc_api_keys (id, name, key_prefix, key_hash, project_id) VALUES (?, ?, ?, ?, ?)",
    ).run(id, name, prefix, hash, projectId);
    sendJson(res, 201, { id, name, key_prefix: prefix, project_id: projectId, token });
    return true;
  }

  if (req.method === "DELETE" && path.startsWith("/api/api-keys/")) {
    const role = requestRole(db, uid, req, runtime);
    if (!role || !canAccessApiKeys(role)) {
      forbid(res, 403, "Admin only");
      return true;
    }
    const id = path.slice("/api/api-keys/".length);
    db.prepare("DELETE FROM ypqc_api_keys WHERE id = ?").run(id);
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}

function serveStatic(
  res: ServerResponse,
  filePath: string,
  opts?: { noCache?: boolean },
): void {
  const ext = extname(filePath).toLowerCase();
  const types: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".json": "application/json",
  };
  const noCache =
    opts?.noCache && (ext === ".html" || ext === ".js" || ext === ".css");
  res.writeHead(200, {
    "Content-Type": types[ext] ?? "application/octet-stream",
    ...(noCache ? { "Cache-Control": "no-store" } : {}),
  });
  createReadStream(filePath).pipe(res);
}

export interface WebServerHandle {
  port: number;
  dbPath: string;
  close: () => Promise<void>;
}

export type StartWebServerOptions = {
  /** Shorthand for {@link resolveWebServerRuntime} debug profile. */
  debug?: boolean;
};

export function startWebServer(
  port: number,
  cwd = process.cwd(),
  options: StartWebServerOptions = {},
): Promise<WebServerHandle> {
  const runtime = resolveWebServerRuntime(options);
  const db = openWebDb(cwd);
  const root = staticRoot();
  if (!existsSync(join(root, "index.html"))) {
    throw new Error(
      `Web UI not built. Run: npm run build:web-ui (expected ${root}/index.html)`,
    );
  }

  const server = createServer(async (req, res) => {
    try {
      if (!req.url) {
        res.writeHead(400);
        res.end();
        return;
      }
      const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`);
      if (url.pathname.startsWith("/api/")) {
        if (runtime.apiRequestLogging) {
          const method = req.method ?? "GET";
          const apiPath = url.pathname;
          const started = Date.now();
          res.on("finish", () => {
            console.error(
              `[web:api] ${method} ${apiPath} ${res.statusCode} ${Date.now() - started}ms`,
            );
          });
        }
        const handled = await handleApi(db, req, res, url, runtime);
        if (handled) return;
      }
      let rel = url.pathname === "/" ? "/index.html" : url.pathname;
      const filePath = join(root, rel);
      const staticOpts = runtime.staticNoCache ? { noCache: true as const } : undefined;
      if (!filePath.startsWith(root) || !existsSync(filePath) || statSync(filePath).isDirectory()) {
        if (existsSync(join(root, "index.html"))) {
          serveStatic(res, join(root, "index.html"), staticOpts);
          return;
        }
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      serveStatic(res, filePath, staticOpts);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      sendJson(res, 500, {
        error: runtime.exposeErrorDetails ? message : "Internal server error",
      });
    }
  });

  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, "127.0.0.1", () => {
      const addr = server.address();
      const actual = typeof addr === "object" && addr ? addr.port : port;
      resolve({
        port: actual,
        dbPath: webDbPath(cwd),
        close: () =>
          new Promise((res, rej) => {
            server.close((e) => (e ? rej(e) : res()));
            db.close();
          }),
      });
    });
  });
}