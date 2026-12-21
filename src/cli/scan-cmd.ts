import { formatCliBannerBlock } from "./banner.js";

export function scanUsage(): void {
  console.log(`${formatCliBannerBlock("scan")}Usage:
  yang-pqc scan [options]

Required:
  --path, -p <path>     Repository path to scan

Options:
  --policy <pack>       Policy pack id (else user default from policy --set-policy)
  -f, --format <fmt>    Export: json, md, cyclonedx, sarif
  -o, --output <file>   Output filename
  -h, --help            Help
`);
}