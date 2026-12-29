import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { packageRoot } from "../paths.js";
import type { PlaybookRef } from "../types.js";

interface PlaybookFile {
  version?: number;
  entries?: Record<string, PlaybookRef & { stacks?: PlaybookRef["stacks"] }>;
}

let cached: Map<string, PlaybookRef> | null = null;

export function resetPlaybookCache(): void {
  cached = null;
}

function loadPlaybookMap(): Map<string, PlaybookRef> {
  if (cached) return cached;
  const path = join(packageRoot(), "policy", "playbook.yaml");
  const doc = parse(readFileSync(path, "utf8")) as PlaybookFile;
  cached = new Map(Object.entries(doc.entries ?? {}));
  return cached;
}

export function playbookForRule(ruleId: string): PlaybookRef | undefined {
  return loadPlaybookMap().get(ruleId);
}