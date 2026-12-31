import { formatCliBannerBlock } from "./banner.js";

export function baselineUsage(): void {
  console.log(`${formatCliBannerBlock("baseline")}Usage:
  yang-pqc baseline [options]

Required:
  -i, --input <file>    CBOM JSON (resolved, accepted risk, false positive, compliant; accepted risk may include status_expires_at)

Options:
  -o, --output <file>   Baseline file (default: yang-pqc-workspace/baseline/ypqc-cbom-baseline-{target}-<timestamp>.json)
  -h, --help            Help
`);
}