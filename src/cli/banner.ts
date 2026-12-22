import { currentVersion } from "./update.js";

const RULE = "─".repeat(48);

export type CliBannerMode = "root" | "scan" | "policy" | "snapshot" | "verify";

function titleLine(mode: CliBannerMode, version: string): string {
  switch (mode) {
    case "scan":
      return `Yang-PQC - CBOM / PQC Inventory Scan · v${version}`;
    case "policy":
      return `Yang-PQC - CBOM / PQC Inventory Policy · v${version}`;
    case "snapshot":
      return `Yang-PQC - CBOM / PQC Inventory Snapshot · v${version}`;
    case "verify":
      return `Yang-PQC - CBOM / PQC Inventory Verify · v${version}`;
    default:
      return `Yang-PQC - CBOM / PQC Inventory · v${version}`;
  }
}

function bannerLines(mode: CliBannerMode): string[] {
  const version = currentVersion();
  return ["", "", titleLine(mode, version), RULE, ""];
}

/** Simple text banner — not used during active `scan --path` (figlet banner on stderr). */
export function formatCliBannerBlock(mode: CliBannerMode = "root"): string {
  return `${bannerLines(mode).join("\n")}\n`;
}

export function printCliBanner(mode: CliBannerMode = "root", stream: "stdout" | "stderr" = "stdout"): void {
  const text = bannerLines(mode).join("\n");
  if (stream === "stderr") {
    console.error(text);
  } else {
    console.log(text);
  }
}