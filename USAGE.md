# Yang PQC CLI usage

Package **`@yangyangxresearch/yang-pqc`**. Primary binary: **`yang-pqc`** (alias **`pqc-cbom`**). Node.js 20+.

```bash
npx yang-pqc <command> [options]
yang-pqc -h                    # top-level commands
yang-pqc scan -h               # per-command help (matches flags in code)
```

For CI wiring and baseline workflows, see [INTEGRATION.md](INTEGRATION.md). Policy pack overview: [README.md](README.md#policy).

---

## `scan`

Run a cryptography inventory (CBOM). Requires a **scan target** (pick one or combine targets below).

### Scan targets (required: at least one)

| Flag | Purpose |
|------|---------|
| `-p`, `--path <dir>` | Walk a local directory (source, config, deps, keys, …). |
| `-g`, `--git <source>` | Clone/fetch a repo: `org/repo`, GitHub/GitLab URL, or `git@github.com:org/repo` with optional `#branch`. |
| `-u`, `--url <url>` | **Repeatable.** Remote probe. Mix schemes in one run. |
| `--tls-log <file>` | Parse an offline OpenSSL-style TLS log (no live connection). |
| `--audit-local-keys` | Audit `~/.ssh` on the machine running the CLI (can run **alone** without `-p`). |

**`-u` URL schemes**

| Scheme | Behavior |
|--------|----------|
| `https://` / `http://` | Live TLS probe + **JWKS/OIDC** on that origin. |
| `smtp://`, `imap://`, `postgres://` / `postgresql://` | STARTTLS (and implicit TLS where applicable). |
| `ssh://host[:port]` | SSH KEX algorithm probe. |

Examples:

```bash
yang-pqc scan -p .
yang-pqc scan -g yangyang-research/yang-pqc
yang-pqc scan -u https://api.example.com -u ssh://jump.internal
yang-pqc scan -p . -u https://api.example.com --tls-log ./session.log
yang-pqc scan --audit-local-keys
```

### Options

| Flag | Default / notes |
|------|-----------------|
| `--policy <pack>` | User default from `yang-pqc policy --set-policy`, else bundled default. |
| `--max-depth <n>` | Walk depth `1–20` (default **10**). Required internally; invalid value → usage. |
| `-e`, `--exclude <glob>` | Extra path excludes (repeatable; commas ok). |
| `--exclude-scope <s>` | Drop findings from summary/output: `source`, `test`, `vendored`, `dependency` (repeatable). |
| `--fail-on <gate>` | Exit **1** if any production-scope finding matches. Repeat or comma-separate. Gates: PQC labels (`vulnerable`, `review`, `pqc_ready`, `unresolved`, `inconclusive`) or postures (`exposed`, `interim`, `cnsa_2_ready`, `pq_native`). |
| `-f`, `--format <fmt>` | `json` (native CBOM), `md`, `cyclonedx` (1.7), `sarif`. |
| `-o`, `--output <file>` | Write export (**must** pair with `-f`). Extension must match format. |
| `-h`, `--help` | Scan usage. |

### Output behavior

- **Multiple targets in one run** (`-p` / `-g` plus repeatable `-u`, or several `-u`, or `--tls-log` / `--audit-local-keys` combined): **one CBOM report per target**, not merged. Auto-save uses one file per target under `yang-pqc-workspace/cbom/`.
- **No `-f` / `-o`:** Writes **native CBOM JSON** to `yang-pqc-workspace/cbom/ypqc-cbom-<target>-<timestamp>.json` and prints a summary on stderr (per target).
- **With `-f`:** Writes to `-o` or stdout (if `-f` only). Several targets with `-f` require `-o`; each file is `-o` with `-<target-slug>` before the extension (e.g. `results.sarif` → `results-api-example-com.sarif`).
- **Repo config:** Optional **`.yang-pqc.json`** at scan root for `pathLabels` → `source_scope` overrides.

```bash
yang-pqc scan -p . -f cyclonedx -o bom.cdx.json
yang-pqc scan -p . -f sarif -o results.sarif
```

---

## `verify`

Rescan and compare findings to a **baseline** file. Fails when new findings are not waived in the baseline, or when a **resolved** slot still appears.

### Required

| Flag | Purpose |
|------|---------|
| One scan target | Same as `scan` (`-p`, `-g`, `-u`, `--tls-log`, `--audit-local-keys`). |
| `-b`, `--baseline <file>` | Baseline JSON from `baseline` command. |

### Options

| Flag | Notes |
|------|--------|
| `-o`, `--output <file>` | Verify result JSON (default: `yang-pqc-workspace/verify/ypqc-verify-*.json`). |
| `--max-depth`, `-e`, `--exclude-scope` | Same as `scan`. |
| `-h`, `--help` | Verify usage. |

```bash
yang-pqc verify -p . -b .yang-pqc/cbom-baseline.json
yang-pqc verify -g org/app -b baseline.json -o verify-out.json
```

Policy pack is taken from the baseline file, not from `--policy`.

---

## `baseline`

Build a baseline JSON from a reviewed **native CBOM** report (`-f json`).

### Required

| Flag | Purpose |
|------|---------|
| `-i`, `--input <file>` | CBOM JSON where findings have workflow status set. |

Only findings with status **`resolved`**, **`accepted_risk`**, **`false_positive`**, or **`compliant`** are included (`open` / `in_progress` are skipped). For `accepted_risk`, optional `status_expires_at` is stored.

### Options

| Flag | Notes |
|------|--------|
| `-o`, `--output <file>` | Default: `yang-pqc-workspace/baseline/ypqc-cbom-baseline-<target>-<timestamp>.json`. |
| `-h`, `--help` | Baseline usage. |

```bash
yang-pqc scan -p . -f json -o .yang-pqc/cbom.json
# Edit finding statuses in cbom.json (or via Yang Studio)
yang-pqc baseline -i .yang-pqc/cbom.json -o .yang-pqc/cbom-baseline.json
```

**Note:** `snapshot` is deprecated; use `baseline`.

---

## `policy`

Inspect and configure policy packs under `policy/packs/`.

| Flag | Purpose |
|------|---------|
| `--list` | Table of pack ids, versions, rule counts, default marker. |
| `--show <pack>` | Rules table for one pack. |
| `--set-policy [pack]` | Persist default pack for scans without `--policy`. No arg → interactive menu (TTY). |
| `--update` | Sync policy from `policy.manifest` on `github.com/YangYang-Research/yang-pqc` (`main`; commit-pinned raw URLs). |
| `--json` | Machine-readable output for list/show/set/update. |
| `-h`, `--help` | Policy usage. |

```bash
yang-pqc policy --list
yang-pqc policy --show yyng-default
yang-pqc policy --set-policy yyng-default
yang-pqc policy --update
```

Config path is printed when setting default (typically under user config dir).

---

## `diff`

Compare two **native CBOM JSON** files by finding fingerprint.

```bash
yang-pqc diff old.json new.json
```

Prints JSON: `{ "added": [finding ids…], "removed": [finding ids…] }`.

---

## `update`

Install or upgrade the global/latest npm package (wrapper around npm).

```bash
yang-pqc update
yang-pqc update --tag 0.1.8 --yes
```

---

## `version`

```bash
yang-pqc version
```

Prints package version.

---

## `web`

Local dashboard for CBOM scan reports (SQLite under `yang-pqc-workspace/web/`).

```bash
yang-pqc web
yang-pqc web --port 8080
yang-pqc web --debug
yang-pqc web --reset
yang-pqc web --clear-data
```

### Options

| Flag | Purpose |
|------|---------|
| `--port <n>` | HTTP listen port (default **9000**). |
| `--debug` | **Git checkout / local dev only** (not in published npm): rebuild/watch `web-ui`, log API requests to stderr. On npm installs use plain `web` — UI is prebuilt in `dist/web-ui/`. |
| `--reset` | Delete the web SQLite file before start (users, sessions, API keys, projects, scans). |
| `--clear-data` | Remove projects and scans only; keep users, sessions, and API keys. |
| `-h`, `--help` | Match `yang-pqc web -h`. |

### Defaults

| Item | Value |
|------|--------|
| URL | `http://127.0.0.1:9000` |
| Database | `yang-pqc-workspace/web/yang-pqc-web.db` |
| First login | `admin` / `1` (must change password on first sign-in) |

### API import

Create an API key in the dashboard, then:

```bash
curl -sS -X POST "http://127.0.0.1:9000/api/v1/import" \
  -H "Authorization: Bearer ypqc_…" \
  -F "projectId=<project-uuid>" \
  -F "file=@yang-pqc-workspace/cbom/ypqc-cbom-example.json;type=application/json"
```

Multipart fields: `projectId` (or `project_id`) and `file` (native scan JSON, `schema_version: 2`). To add a version to an existing scan series, also send `newVersionOfScan` (scan id from that series).

### Dashboard build

**Published npm:** `dist/web-ui/` is bundled at publish time — run `yang-pqc web` only; do not use `--debug`.

**Git clone:** run `npm run build` once, or `npm run web:debug` / `yang-pqc web --debug` while editing `web-ui/`. UI stack: [shadcn/ui](https://ui.shadcn.com/docs/installation) (`web-ui/components.json`).

---

## Workspace layout

| Path | Contents |
|------|-----------|
| `yang-pqc-workspace/cbom/` | Auto-saved scan reports (`ypqc-cbom-*.json`). |
| `yang-pqc-workspace/baseline/` | Auto-saved baselines when `-o` omitted. |
| `yang-pqc-workspace/verify/` | Auto-saved verify results. |
| `yang-pqc-workspace/git-cache/` | Checkout cache for `-g` scans. |
| `yang-pqc-workspace/web/` | `yang-pqc web` SQLite database. |

---

## Environment

| Variable | Effect |
|----------|--------|
| `YANG_PQC_POLICY_DIR` | Load policy from this directory instead of bundled/user sync path. |
| `YANG_PQC_CONFIG` | Policy default config file location (used by `policy --set-policy`). |

---

## Quick reference

```text
scan      Inventory → CBOM (local, git, remote, tls-log, ~/.ssh)
verify    scan + compare to baseline
baseline  CBOM → baseline slots
policy    list | show | set-default | update
diff      two CBOM JSONs
web       local CBOM dashboard (SQLite; --debug git dev only)
update    npm upgrade CLI
version   print version
```