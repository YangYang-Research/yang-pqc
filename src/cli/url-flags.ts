import type { CliFlagValue } from "./exclude-flags.js";
import { collectRepeatableFlag } from "./scan-flags.js";

export function collectScanUrls(flags: Map<string, CliFlagValue>): string[] {
  return collectRepeatableFlag(flags, "url");
}