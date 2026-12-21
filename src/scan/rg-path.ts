import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

let cached: string | null = null;

/** Bundled ripgrep from @vscode/ripgrep, else `rg` on PATH. */
export function ripgrepExecutable(): string {
  if (cached) return cached;

  try {
    const require = createRequire(fileURLToPath(import.meta.url));
    const mod = require("@vscode/ripgrep") as { rgPath?: string };
    if (mod.rgPath && existsSync(mod.rgPath)) {
      cached = mod.rgPath;
      return cached;
    }
  } catch {
    /* optional at install time on exotic platforms */
  }

  cached = "rg";
  return cached;
}