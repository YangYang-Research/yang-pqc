import { formatCliBannerBlock } from "./banner.js";

export function scanUsage(): void {
  console.log(`${formatCliBannerBlock("scan")}Usage:
  yang-pqc scan [options]

Required (one of):
  -p, --path <path>     Path to scan
  -g, --git <repo>      GitHub org/repo or GitLab URL on any host (#branch); gh/glab, else git, else zip
  -u, --url <url>       Remote probe: https/http (TLS+JWKS), smtp/imap/postgres, ssh://
  --tls-log <file>      OpenSSL-style TLS session log (cipher/curve/protocol; no live connect)
  --audit-local-keys    Local ~/.ssh public keys + authorized_keys
Options:
  --policy <pack>       Policy pack id (else user default from policy --set-policy)
  --max-depth <n>       Directory search depth (default 10, max 20)
  -e, --exclude <glob>  Extra path exclude (comma-separated ok; ** globs)
  --exclude-scope <s>   Hide findings: source|test|vendored|dependency
  --fail-on <gate>      Exit 1: pqc labels or posture (exposed|interim|cnsa_2_ready|pq_native)
  -f, --format <fmt>    Export: json, md, cyclonedx, sarif
  -o, --output <file>   Output filename
  -h, --help            Help
`);
}