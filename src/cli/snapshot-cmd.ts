import { formatCliBannerBlock } from "./banner.js";

export function snapshotUsage(): void {
  console.log(`${formatCliBannerBlock("snapshot")}Usage:
  yang-pqc snapshot [options]

Required:
  -c, --create          Write accepted-findings snapshot from a scan
  -p, --path <path>     Path to scan
  -o, --output <file>   Snapshot JSON output path

Options:
  --policy <pack>       Policy pack id (else user default from policy --set-policy)
  --max-depth <n>       Directory search depth (default 10, max 20)
  -e, --exclude <glob>  Extra path exclude (repeatable; comma-separated ok; ** globs)
  -h, --help            Help
`);
}