import { formatCliBannerBlock } from "./banner.js";

export function scanUsage(): void {
  console.log(`${formatCliBannerBlock("scan")}Usage:
  yang-pqc scan [options]

Required:
  --path, -p <path>     Path to scan

Options:
  --policy <pack>       Policy pack id (else user default from policy --set-policy)
  --max-depth <n>       Directory search depth (default 10, max 20)
  -e, --exclude <glob>  Extra path exclude (repeatable; comma-separated ok; ** globs)
  -f, --format <fmt>    Export: json, md, cyclonedx, sarif
  -o, --output <file>   Output filename
  -h, --help            Help
`);
}