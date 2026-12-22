import { formatCliBannerBlock } from "./banner.js";

export function rootUsage(): void {
  console.log(`${formatCliBannerBlock("root")}Usage:
  yang-pqc <command> [arguments]

Commands:
  scan            Inventory crypto in a repository (CBOM) (-h)
  policy          Policy packs (-h)
  snapshot        Freeze accepted findings from a scan (-h)
  verify          Fail CI if new findings vs snapshot (-h)
  diff            Compare two CBOM JSON files
  update          Install latest version
  version         Print package version
`);
}