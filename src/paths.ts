import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const moduleDir = dirname(fileURLToPath(import.meta.url));

export function packageRoot(): string {
  return join(moduleDir, "..");
}

export function policyDir(): string {
  return join(packageRoot(), "policy");
}