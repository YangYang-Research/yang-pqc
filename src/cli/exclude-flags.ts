import { parseExcludeCliArgs } from "../scan/exclude-match.js";

export type CliFlagValue = string | boolean | string[];

export function appendCliFlag(flags: Map<string, CliFlagValue>, key: string, value: string): void {
  const prev = flags.get(key);
  if (prev === undefined) {
    flags.set(key, value);
    return;
  }
  if (Array.isArray(prev)) {
    prev.push(value);
    return;
  }
  if (typeof prev === "string") {
    flags.set(key, [prev, value]);
    return;
  }
  flags.set(key, value);
}

export function collectExcludeGlobs(flags: Map<string, CliFlagValue>): string[] {
  const raw = flags.get("exclude");
  if (raw === undefined || raw === true) return [];
  const list = (Array.isArray(raw) ? raw : [raw]).filter((v): v is string => typeof v === "string");
  return parseExcludeCliArgs(list);
}