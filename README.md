# @yangyangxresearch/yang-pqc-scan

Repository: [YangYang-Research/yang-pqc](https://github.com/YangYang-Research/yang-pqc)

Post-quantum cryptography inventory (CBOM) scanner for application repos. Produces JSON, Markdown, CycloneDX 1.6, and SARIF 2.1; supports CI baseline gates for **new** findings only.

## Requirements

- Node.js 20+
- [ripgrep](https://github.com/BurntSushi/ripgrep) (`rg`) on `PATH`

## Install

```bash
npm install -D @yangyangxresearch/yang-pqc-scan
```

## Commands

```bash
# Full scan (JSON to stdout)
npx yang-pqc-scan scan /path/to/repo --policy default

# Reports
npx yang-pqc-scan scan . \
  -o cbom.json \
  --report report.md \
  --cyclonedx bom.cdx.json \
  --sarif results.sarif

# CI baseline (commit .pqc-baseline.json in the repo under scan)
npx yang-pqc-scan baseline create . -o .pqc-baseline.json
npx yang-pqc-scan verify . --baseline .pqc-baseline.json

npx yang-pqc-scan update-check
npx yang-pqc-scan update --yes
```

### Scan flags

| Flag | Description |
|------|-------------|
| `--policy` | Pack id (`default` merges YangYang + NIST IR 8547 + NSA 2026) |
| `--skip-deps` | Skip lockfile / manifest dependency CBOM |
| `--deps-only` | Only dependency layer |
| `--cert-dir` | Scan `.pem`/`.crt` for classical keys (P1 review) |
| `--exclude` | Extra ripgrep exclude glob |

## Policy

YAML under [`policy/`](policy/): edit packs and `dependency-catalog.yaml` — do not hardcode catalog labels in TypeScript.

## Development

```bash
npm ci
npm run build
npm test
```

Dogfood YangYang monorepo (optional):

```bash
chmod +x examples/scan-yangyang.sh
./examples/scan-yangyang.sh
```

## License

MIT