import { formatCliBannerBlock } from "./banner.js";

export function verifyUsage(): void {
  console.log(`${formatCliBannerBlock("verify")}Usage:
  yang-pqc verify [options]

Required:
  -p, --path <path>       Path to scan
  -s, --snapshot <file>   Accepted-findings snapshot JSON

Options:
  --max-depth <n>         Directory search depth (default 10, max 20)
  -e, --exclude <glob>    Extra path exclude (repeatable; comma-separated ok; ** globs)
  -h, --help              Help
`);
}