import { readFileSync } from "node:fs";
import type { ScanFileStore } from "../file-store.js";

export function readManifestText(absPath: string, store?: ScanFileStore): string | null {
  if (store) {
    const read = store.getText(absPath);
    return read.ok ? read.text : null;
  }
  try {
    return readFileSync(absPath, "utf8");
  } catch {
    return null;
  }
}
