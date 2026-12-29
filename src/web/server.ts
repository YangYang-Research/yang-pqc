import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { extname, join } from "node:path";
import type { DatabaseSync } from "node:sqlite";
import { packageRoot } from "../paths.js";
import { openWebDb, webDbPath } from "./db.js";
import { generateApiKey, hashApiKey, randomId, verifyPassword } from "./crypto-util.js";
import {
  isFindingWorkflowStatus,
  updateFindingWorkflow,
} from "./finding-status.js";
import type { FindingWorkflowPatchBody } from "./finding-workflow-detail.js";
import { deleteReportFinding } from "./finding-delete.js";
import { importScanResultJson } from "./import-cbom.js";
import { pickProjectId, readMultipartForm } from "./multipart.js";
import {
  createProject,
  deleteProject,
  listProjects,
  requireProjectId,
  updateProject,
} from "./projects.js";

const SESSION_COOKIE = "ypqc_session";
const SESSION_DAYS = 14;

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

function listReports(db: DatabaseSync, projectId?: string | null) {
  const pid = projectId?.trim();
  if (pid) {
    return db
      .prepare(
        `SELECT id, project_id, display_name, scanned_at, policy_pack, findings_count,
                import_source, created_at, scan_root
         FROM ypqc_cbom_reports
         WHERE project_id = ?
         ORDER BY created_at DESC LIMIT 200`,
      )
      .all(pid);
  }
  return db
    .prepare(
      `SELECT id, project_id, display_name, scanned_at, policy_pack, findings_count,
              import_source, created_at, scan_root
       FROM ypqc_cbom_reports ORDER BY created_at DESC LIMIT 200`,
    )
    .all();
}

function getReport(db: DatabaseSync, id: string) {
  const report = db
    .prepare(
      `SELECT id, project_id, display_name, scanned_at, policy_pack, findings_count, summary_json,
              scan_root, tool_name, tool_version, duration_ms, import_source, created_at
       FROM ypqc_cbom_reports WHERE id = ?`,
    )
    .get(id);
  if (!report) return null;
  const findings = db
    .prepare(
      `SELECT finding_id, rule_id, severity, priority, status, pqc_label, location_json, source,
              algorithm, policy_violations_json, recommended_json,
              post_quantum_impact, nist_status, notes, role, fingerprint, detail_json
       FROM ypqc_cbom_findings WHERE report_id = ? ORDER BY severity DESC, rule_id ASC LIMIT 500`,
    )
    .all(id);
  return { report, findings };
}

async function handleApi(
  db: DatabaseSync,
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
): Promise<boolean> {
  const path = url.pathname;

  if (req.method === "POST" && path === "/api/auth/login") {
    const body = JSON.parse(await readBody(req, 65536)) as { username?: string; password?: string };
    const row = db
      .prepare("SELECT id, password_hash FROM ypqc_local_users WHERE username = ? LIMIT 1")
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
    sendJson(res, 200, { ok: true, username: body.username });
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
    const user = db
      .prepare("SELECT username FROM ypqc_local_users WHERE id = ?")
      .get(uid) as { username: string };
    sendJson(res, 200, { username: user.username });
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
  if (!uid && path.startsWith("/api/")) {
    sendJson(res, 401, { error: "Unauthorized" });
    return true;
  }

  if (req.method === "GET" && path === "/api/projects") {
    sendJson(res, 200, { projects: listProjects(db) });
    return true;
  }

  if (req.method === "POST" && path === "/api/projects") {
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

  if (req.method === "DELETE" && path.startsWith("/api/reports/")) {
    const id = path.slice("/api/reports/".length);
    if (!id || id.includes("/")) {
      sendJson(res, 400, { error: "Invalid report id" });
      return true;
    }
    const result = db.prepare("DELETE FROM ypqc_cbom_reports WHERE id = ?").run(id);
    if (result.changes === 0) {
      sendJson(res, 404, { error: "Not found" });
      return true;
    }
    sendJson(res, 200, { ok: true });
    return true;
  }

  const reportFindingMatch = path.match(/^\/api\/reports\/([^/]+)\/findings\/([^/]+)$/);
  if (req.method === "DELETE" && reportFindingMatch) {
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

  if (req.method === "POST" && path === "/api/imports/cbom") {
    const raw = await readBody(req);
    const body = JSON.parse(raw || "{}") as {
      json?: string;
      displayName?: string;
      projectId?: string;
    };
    const payload = body.json ?? raw;
    try {
      const result = importScanResultJson(db, payload, "ui", {
        displayName: body.displayName,
        projectId: body.projectId,
      });
      sendJson(res, result.duplicate ? 200 : 201, result);
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
    }
    return true;
  }

  if (req.method === "GET" && path === "/api/api-keys") {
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
    const body = JSON.parse(await readBody(req, 65536)) as {
      name?: string;
      projectId?: string;
    };
    const name = (body.name ?? "API import").trim().slice(0, 128) || "API import";
    let projectId: string;
    try {
      projectId = requireProjectId(db, body.projectId);
    } catch (err) {
      sendJson(res, 400, { error: err instanceof Error ? err.message : String(err) });
      return true;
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
    const id = path.slice("/api/api-keys/".length);
    db.prepare("DELETE FROM ypqc_api_keys WHERE id = ?").run(id);
    sendJson(res, 200, { ok: true });
    return true;
  }

  return false;
}

function serveStatic(res: ServerResponse, filePath: string): void {
  const ext = extname(filePath).toLowerCase();
  const types: Record<string, string> = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".svg": "image/svg+xml",
    ".ico": "image/x-icon",
    ".json": "application/json",
  };
  res.writeHead(200, { "Content-Type": types[ext] ?? "application/octet-stream" });
  createReadStream(filePath).pipe(res);
}

export interface WebServerHandle {
  port: number;
  dbPath: string;
  close: () => Promise<void>;
}

export function startWebServer(port: number, cwd = process.cwd()): Promise<WebServerHandle> {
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
        const handled = await handleApi(db, req, res, url);
        if (handled) return;
      }
      let rel = url.pathname === "/" ? "/index.html" : url.pathname;
      const filePath = join(root, rel);
      if (!filePath.startsWith(root) || !existsSync(filePath) || statSync(filePath).isDirectory()) {
        if (existsSync(join(root, "index.html"))) {
          serveStatic(res, join(root, "index.html"));
          return;
        }
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      serveStatic(res, filePath);
    } catch (err) {
      sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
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