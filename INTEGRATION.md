# Integrating Yang PQC with CI

How to run `scan` and `verify` in pipelines, maintain a committed CBOM baseline, check JSON output in job steps, and example **GitHub Actions** and **Jenkins** configurations.

Full CLI flags and the local web dashboard are documented in [USAGE.md](USAGE.md).

## 1. Requirements

- Node.js 20+
- CLI via npm: `npx --yes @yangyangxresearch/yang-pqc@latest` (no `npm install` in the app repo required; the published package ships prebuilt `dist/`)

## 2. Integration patterns

There are two integration patterns. Pick one per job (or run both in separate jobs when you want inventory plus baseline enforcement).

| Pattern | Command | Typical gate | When to use |
|---------|---------|----------------|-------------|
| **Scan** | `scan` | `summary.total` in CBOM JSON (e.g. zero open findings) | PR/scheduled inventory, SARIF upload, no committed baseline |
| **Verify** | `verify` | `status` in verify JSON (`pass` / `fail`) | Repo ships `.yang-pqc/cbom-baseline.json`; allow only reviewed deltas |

Scan and verify both exit **0** when the tool succeeds; **pipeline steps** decide pass/fail from JSON (see [4. GitHub Actions](#4-github-actions) and [5. Jenkins](#5-jenkins)).

### 2.1 Scan

Cryptography inventory of the checked-out tree. Produces a CBOM report.

```bash
npx --yes @yangyangxresearch/yang-pqc@latest scan -p .
```

Gate on taxonomy labels (exit **1** when any production-scope finding matches):

```bash
npx --yes @yangyangxresearch/yang-pqc@latest scan -p . --fail-on vulnerable,review
```

Scan target (pick one or combine with `-p` / `-g`): **`-u` / `--url`** (repeatable, mix schemes) — **TLS + JWKS** for `https://` / `http://`, STARTTLS for `smtp://` / `imap://` / `postgresql://`, **SSH KEX** for `ssh://host[:port]`, **PQ TLS offer** when OpenSSL supports it; or **`--tls-log <file>`** alone for offline OpenSSL-style session logs (cipher/curve/protocol). Extra IdP: `-u https://idp…`. Repo walk: `sshd_config` / `ssh_config` and file-first **nginx, Apache, Envoy, Caddy, Java** TLS directives. Path scope overrides: `.yang-pqc.json` and `--exclude-scope test,vendored`.

CBOM JSON includes `pqc_label`, `source_scope`, `compliance_tier`, `compliance_posture` (`exposed` | `interim` | `cnsa_2_ready` | `pq_native`), `key_profile`, `playbook` (with `stacks` + `agent_prompt`), `summary.key_assets`, and `summary.quantum_readiness_score`. Use `--fail-on exposed` for PP-26-style gates. **`--audit-local-keys` alone** runs a `~/.ssh` audit (no `-p` required); combine with `-p`/`-u` when you want repo or remote targets in the same CBOM. CycloneDX export uses spec **1.7**.

### 2.2 Verify

Rescan the tree and compare findings to a committed baseline file. The baseline selects the policy pack.

```bash
npx --yes @yangyangxresearch/yang-pqc@latest verify -p . -b .yang-pqc/cbom-baseline.json
```

## 3. How to create a baseline

A baseline is a small JSON file committed at a stable path such as `.yang-pqc/cbom-baseline.json`. `verify` loads it and fails when the tree has **new** findings that are not waived in the baseline, or when a **resolved** slot still appears in the scan.

### 3.1 Scan to CBOM JSON

Use the same policy pack you intend for CI (`--policy` if you override the default in `config.json`).

```bash
mkdir -p .yang-pqc
npx --yes @yangyangxresearch/yang-pqc@latest scan -p . -f json -o .yang-pqc/cbom.json
```

### 3.2 Review findings in the CBOM

Fresh scans mark findings as **`open`**. The `baseline` command only includes reviewed statuses:

| `status` in CBOM | Included in baseline |
|------------------|----------------------|
| `resolved` | Yes — expected gone on the next scan |
| `accepted_risk` | Yes — allowed to remain (optional `status_expires_at`) |
| `false_positive` | Yes — ignored on verify |
| `compliant` | Yes — treated as an allowed posture for verify |
| `open`, `in_progress` | No — skipped |

Update each finding in `.yang-pqc/cbom.json`, or review in **Yang Studio** / import the CBOM into **`yang-pqc web`** (see [USAGE.md § web](USAGE.md#web)), before running `baseline`.

### 3.3 Build the baseline file

```bash
npx --yes @yangyangxresearch/yang-pqc@latest baseline \
  -i .yang-pqc/cbom.json \
  -o .yang-pqc/cbom-baseline.json
```

The CLI copies the report’s `policy_pack` into the baseline. If every finding is still `open`, `baseline` exits with an error and writes nothing.

### 3.4 Commit and wire verify in CI

```bash
git add .yang-pqc/cbom-baseline.json
```

Run `verify` in pipelines (see [4.2 Verify](#42-verify)). When crypto changes after review, scan again, adjust statuses, regenerate the baseline, and open a PR with security review on baseline diffs.

**Repos with no findings:** use the [scan](#21-scan) pattern only (`summary.total` gate). You do not need a baseline file until you adopt verify.

## 4. GitHub Actions

### 4.1 Scan

This repository ships a reference workflow: [`.github/workflows/yang-pqc-sarif.yml`](.github/workflows/yang-pqc-sarif.yml) (`npm ci` + build, then `node dist/cli.js scan -f sarif` with `--exclude-scope test,vendored`, `upload-sarif`). Consumer repos should use `npx --yes @yangyangxresearch/yang-pqc@latest` instead.

Each `scan` run supports one `-f` format. Use two steps when you want both outputs.

| Output | Upload action | Purpose |
|--------|---------------|---------|
| CBOM **JSON** | `actions/upload-artifact` | Download report from the Actions run; pair with a `jq` gate on `summary.total` |
| **SARIF** | `github/codeql-action/upload-sarif` | Code scanning alerts (requires GitHub code scanning / GHAS where applicable) |

```yaml
name: yang-pqc

on:
  pull_request:
  push:
    branches: [main]
  schedule:
    - cron: "0 6 * * 1"

jobs:
  yang-pqc:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - name: CBOM JSON
        run: npx --yes @yangyangxresearch/yang-pqc@latest scan -p . -f json -o .yang-pqc/cbom.json
      - name: Check Gate
        run: test "$(jq '.summary.total' .yang-pqc/cbom.json)" -eq 0
      - name: Upload CBOM artifact
        uses: actions/upload-artifact@v4
        with:
          name: yang-pqc-cbom
          path: .yang-pqc/cbom.json
      - name: SARIF
        run: npx --yes @yangyangxresearch/yang-pqc@latest scan -p . -f sarif -o .yang-pqc/results.sarif
      - name: Upload SARIF to Code Scanning
        uses: github/codeql-action/upload-sarif@v3
        with:
          sarif_file: .yang-pqc/results.sarif
        continue-on-error: true
```

On scheduled report-only jobs, omit the gate step. Omit the SARIF steps if you do not use code scanning.

### 4.2 Verify

```yaml
name: yang-pqc-verify

on:
  pull_request:
  push:
    branches: [main]

jobs:
  pqc-verify:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: "22"
      - run: npx --yes @yangyangxresearch/yang-pqc@latest verify -p . -b .yang-pqc/cbom-baseline.json -o .yang-pqc/verify.json
      - name: Gate verify
        run: test "$(jq -r '.status' .yang-pqc/verify.json)" = pass
```

### 4.3 Scanning another GitHub or GitLab repo (`-g`)

Public GitHub: `yang-pqc verify -g org/repo -b .yang-pqc/cbom-baseline.json`

Public GitLab: `yang-pqc verify -g https://gitlab.com/group/project -b .yang-pqc/cbom-baseline.json` (bare `org/repo` stays GitHub). Nested groups: `https://gitlab.com/group/sub/project`. Self-hosted: `https://gitlab.example.com/group/project`.

If `gh` / `glab` is missing, Yang PQC falls back to `git clone --depth 1` (uses existing Git credentials). If `git` is also missing, it downloads a public zip/archive.

Private GitHub: install [GitHub CLI](https://cli.github.com/) on the runner and authenticate (`gh auth login` or `GH_TOKEN` with `repo` read). Yang PQC uses `gh api` zipball when `gh` is on `PATH`.

Private GitLab: install [GitLab CLI](https://gitlab.com/gitlab-org/cli) (`glab`) and authenticate. Yang PQC uses `glab api` archive when `glab` is on `PATH`.

```yaml
env:
  GH_TOKEN: ${{ secrets.GITHUB_TOKEN }}
```

Use a custom ref: `org/repo#feature-branch` or `https://gitlab.com/group/project#feature-branch`.

## 5. Jenkins

### 5.1 Declarative pipeline (Node on agent)

Assume **Node 20+** and `npm` on the agent (or a Docker agent with `node:22`).

```groovy
pipeline {
  agent any

  options {
    timestamps()
    timeout(time: 30, unit: 'MINUTES')
  }

  stages {
    stage('Checkout') {
      steps {
        checkout scm
      }
    }

    stage('Install') {
      steps {
        sh 'node -v'
      }
    }

    stage('Yang PQC scan') {
      steps {
        sh 'npx --yes @yangyangxresearch/yang-pqc@latest scan -p . -f json -o .yang-pqc/cbom.json'
        sh 'test "$(jq \'.summary.total\' .yang-pqc/cbom.json)" -eq 0'
        archiveArtifacts artifacts: '.yang-pqc/cbom.json', allowEmptyArchive: true
      }
    }

    stage('Yang PQC verify') {
      when { expression { return fileExists('.yang-pqc/cbom-baseline.json') } }
      steps {
        sh 'npx --yes @yangyangxresearch/yang-pqc@latest verify -p . -b .yang-pqc/cbom-baseline.json -o .yang-pqc/verify.json'
        sh 'test "$(jq -r \'.status\' .yang-pqc/verify.json)" = pass'
      }
    }
  }

  post {
    failure {
      echo 'New or regressed crypto findings — update baseline after security review or fix code.'
    }
  }
}
```

### 5.2 Jenkins without project `package.json`

```groovy
stage('Yang PQC verify') {
  steps {
    sh '''
      npx --yes @yangyangxresearch/yang-pqc@latest verify \
        -p . \
        -b .yang-pqc/cbom-baseline.json \
        -o .yang-pqc/verify.json
      test "$(jq -r '.status' .yang-pqc/verify.json)" = pass
    '''
  }
}
```

### 5.3 Multibranch / PR jobs

- **Scan-only pipelines:** run `yang-pqc scan` on every branch; publish artifacts.
- **Baseline pipelines:** run `yang-pqc verify` when `.yang-pqc/cbom-baseline.json` exists; require security review when that file changes.
- Cache `node_modules` per branch; do not cache `yang-pqc-workspace/` (ephemeral).

### 5.4 Freestyle job

1. **Source:** Git, clean checkout  
2. **Build Environment:** NodeJS plugin → Node 20+  
3. **Build step:** `npx --yes @yangyangxresearch/yang-pqc@latest scan` / `verify` as needed  
4. **Post-build:** Archive CBOM / `yang-pqc-workspace/verify/*.json` as needed

---

## 6. Excludes and monorepos

Default excludes skip `node_modules/`, build output, VCS metadata, and similar paths (`.github/` workflows **are** scanned).

Extra paths:

```bash
yang-pqc verify -p . -b .yang-pqc/cbom-baseline.json \
  -e '**/vendor/**' -e '**/third_party/**'
```

Limit depth on huge trees: `--max-depth 15` (default 10, max 20).

---

## 7. Policy packs in CI

The npm package ships bundled policy under `policy/`. CI does **not** need `yang-pqc policy --update` for each build.

Optionally refresh policy on maintainer workstations (sync from `policy.manifest` on `github.com/YangYang-Research/yang-pqc`, `main`):

```bash
yang-pqc policy --update
```

Override policy directory (shared runner cache): `YANG_PQC_POLICY_DIR=/opt/yang-pqc-policy`.

Pin upstream policy ref for reproducible updates: `YANG_PQC_POLICY_REF=<commit-sha>`.

---

## 8. Environment variables

| Variable | Purpose |
|----------|---------|
| `YANG_PQC_CONFIG` | Path to `config.json` (`default_policy_pack`) |
| `YANG_PQC_POLICY_DIR` | Override bundled / `~/.yang-pqc/policy` |
| `YANG_PQC_POLICY_REF` | Commit SHA when running `policy --update` |
| `GH_TOKEN` / `GITHUB_TOKEN` | GitHub API for private `-g/--git` fetch via `gh` |
| `GITLAB_TOKEN` / `GLAB_TOKEN` | GitLab API for private `-g/--git` fetch via `glab` |

---

## 9. Troubleshooting CI failures

| Symptom | Likely cause |
|---------|----------------|
| Gate fails on every PR | Wrong path to verify JSON, missing `-o`, or baseline built with different policy pack than scan |
| Gate fails after dependency bump | New crypto dependency — review scan, update baseline or fix dependency |
| `baseline` writes 0 findings | Report still has `open` status only — review in Studio or edit CBOM JSON |
| `-g` private repo 404 | Install/auth `gh` (GitHub) or `glab` (GitLab), or use checkout + `verify -p .` instead |
| Flaky TLS jobs | Use `verify -p .` for source gates; use `-u` only in dedicated network jobs |

Verify JSON path: `-o` flag, or default under `yang-pqc-workspace/verify/` when `-o` is omitted.

---

## 10. Related docs

- [README.md](README.md) — product overview and policy table  
- [USAGE.md](USAGE.md) — CLI and `yang-pqc web` reference  
- [CONTRIBUTING.md](CONTRIBUTING.md) — developing Yang PQC itself  