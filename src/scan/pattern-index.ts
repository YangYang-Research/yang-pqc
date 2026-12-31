import type { PolicyRule } from "../types.js";
import { isDedicatedSecretRule } from "./secret-material.js";

export interface PatternEntry {
  rule: PolicyRule;
  pattern: string;
  re: RegExp;
}

export function buildPatternIndex(rules: PolicyRule[]): { entries: PatternEntry[]; prefilterLiterals: string[] } {
  const entries: PatternEntry[] = [];
  const literalSet = new Set<string>();

  for (const rule of rules) {
    const positiveInventory =
      rule.priority === "P5" ||
      rule.severity === "none" ||
      rule.id.startsWith("inv-");
    if (rule.post_quantum === "ok" && rule.severity === "info" && !positiveInventory) continue;
    if (isDedicatedSecretRule(rule.id)) continue;
    for (const pattern of rule.patterns) {
      entries.push({ rule, pattern, re: new RegExp(pattern, "gi") });
      for (const lit of literalNeedlesFromPattern(pattern)) literalSet.add(lit);
    }
  }

  return { entries, prefilterLiterals: [...literalSet] };
}

function literalNeedlesFromPattern(pattern: string): string[] {
  const out: string[] = [];
  const pem = pattern.match(/-----BEGIN[^\\]+-----/);
  if (pem) out.push(pem[0].replace(/\\-/g, "-"));

  const simple = pattern
    .replace(/\\b/g, "")
    .replace(/\\s/g, " ")
    .replace(/\\./g, ".")
    .replace(/\\\(/g, "(")
    .replace(/\\\)/g, ")")
    .replace(/\[[^\]]*\]/g, "")
    .replace(/[()?+*|^$]/g, " ")
    .split(/\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 4 && /^[\w./+-:='"|-]+$/.test(s));

  for (const s of simple) out.push(s);
  return out;
}

export function textMatchesPrefilter(text: string, literals: string[]): boolean {
  if (!literals.length) return true;
  const lower = text.toLowerCase();
  for (const lit of literals) {
    if (lower.includes(lit.toLowerCase())) return true;
  }
  return false;
}

/** Map one line to all policy rules whose regex matches (post-rg attribution). */
export function rulesMatchingLine(line: string, entries: PatternEntry[]): PolicyRule[] {
  const hits: PolicyRule[] = [];
  const seen = new Set<string>();
  for (const { rule, re } of entries) {
    re.lastIndex = 0;
    if (!re.test(line)) continue;
    if (seen.has(rule.id)) continue;
    seen.add(rule.id);
    hits.push(rule);
  }
  return hits;
}