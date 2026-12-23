import { formatCliBannerBlock } from "./banner.js";

export function baselineUsage(): void {
  console.log(`${formatCliBannerBlock("baseline")}Usage:
  yang-pqc baseline [options]

Required:
  -i, --input <file>    Scan report (CBOM JSON)

Options:
  -o, --output <file>   Baseline file (default: yang-pqc-workspace/baseline/ypqc-cbom-baseline-* from report name)
  -h, --help            Help
`);
}