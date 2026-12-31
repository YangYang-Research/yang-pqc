-- Local yang-pqc web dashboard (subset aligned with Yang Studio ypqc_* tables).

CREATE TABLE IF NOT EXISTS ypqc_local_users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  role TEXT NOT NULL DEFAULT 'viewer' CHECK (role IN ('admin', 'maintainer', 'viewer')),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ypqc_sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES ypqc_local_users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ypqc_projects (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS ypqc_projects_name_unique ON ypqc_projects (name COLLATE NOCASE);

CREATE TABLE IF NOT EXISTS ypqc_api_keys (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  key_prefix TEXT NOT NULL,
  key_hash TEXT NOT NULL UNIQUE,
  project_id TEXT REFERENCES ypqc_projects(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_used_at TEXT
);

CREATE TABLE IF NOT EXISTS ypqc_cbom_reports (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES ypqc_projects(id) ON DELETE CASCADE,
  scan_series_id TEXT NOT NULL,
  scan_version INTEGER NOT NULL DEFAULT 1,
  display_name TEXT,
  schema_version INTEGER NOT NULL DEFAULT 2,
  scanned_at TEXT NOT NULL,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  scan_target_json TEXT NOT NULL,
  policy_pack TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  tool_version TEXT NOT NULL,
  summary_json TEXT NOT NULL,
  findings_count INTEGER NOT NULL DEFAULT 0,
  content_sha384 TEXT,
  raw_report_json TEXT,
  import_source TEXT NOT NULL DEFAULT 'ui',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS ypqc_cbom_findings (
  id TEXT PRIMARY KEY,
  report_id TEXT NOT NULL REFERENCES ypqc_cbom_reports(id) ON DELETE CASCADE,
  finding_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL,
  source TEXT NOT NULL,
  rule_id TEXT NOT NULL,
  algorithm TEXT,
  role TEXT,
  location_json TEXT NOT NULL,
  post_quantum_impact TEXT NOT NULL,
  nist_status TEXT NOT NULL,
  policy_violations_json TEXT NOT NULL DEFAULT '[]',
  recommended_json TEXT NOT NULL DEFAULT '[]',
  priority TEXT NOT NULL,
  severity TEXT NOT NULL,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  pqc_label TEXT,
  compliance_posture TEXT,
  detail_json TEXT,
  UNIQUE (report_id, finding_id)
);

CREATE INDEX IF NOT EXISTS ypqc_cbom_findings_report_idx ON ypqc_cbom_findings (report_id);