import { formatCliBannerBlock } from "./banner.js";

export function verifyUsage(): void {
  console.log(`${formatCliBannerBlock("verify")}Usage:
  yang-pqc verify [options]

Required (one of):
  -p, --path <path>     Path to scan
  -g, --git <repo>      GitHub org/repo or GitLab URL on any host (#branch); gh/glab, else git, else zip
  -u, --url <url>       Remote probe: https/http, smtp/imap/postgres, ssh:// (repeatable)
  --tls-log <file>      OpenSSL-style TLS session log
  --audit-local-keys    Local ~/.ssh audit

Required:
  -b, --baseline <file>   CBOM baseline

Options:
  -o, --output <file>     Verify result JSON (default: yang-pqc-workspace/verify/ypqc-verify-*.json)
  --max-depth <n>         Directory search depth (default 10, max 20)
  -e, --exclude <glob>    Extra path exclude (repeatable; comma-separated ok; ** globs)
  --exclude-scope <s>     Hide findings: source|test|vendored|dependency (repeatable)
  -h, --help              Help
`);
}