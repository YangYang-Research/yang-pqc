import { formatCliBannerBlock } from "./banner.js";

export function rootUsage(): void {
  console.log(`${formatCliBannerBlock("root")}Usage:
  yang-pqc <command> [arguments]

Commands:
  scan            Inventory crypto in a repository (CBOM)
  policy          Policy packs (--list / --show)
  baseline        Create fingerprint baseline from a scan
  verify          Fail CI if new findings vs baseline
  diff            Compare two CBOM JSON files
  update          Install latest version
  version         Print package version
`);
}