import { formatCliBannerBlock } from "./banner.js";

export function rootUsage(): void {
  console.log(`${formatCliBannerBlock("root")}Usage:
  yang-pqc <command> [arguments]

Commands:
  scan            Inventory cryptographic in your assets (CBOM) (-h)
  policy          Policy packs (-h)
  baseline        Build baseline from CBOM (-h)
  verify          Verify assets against CBOM baseline (-h)
  diff            Compare two CBOM files
  web             Local CBOM dashboard (SQLite, default port 9000) (-h)
  update          Install latest version
  version         Print package version
`);
}