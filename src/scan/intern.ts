const strings = new Map<string, string>();

/** Dedupe hot repeated strings (paths, rule ids, algorithm labels) within one scan. */
export function internString(s: string): string {
  const hit = strings.get(s);
  if (hit !== undefined) return hit;
  strings.set(s, s);
  return s;
}

export function resetInternPool(): void {
  strings.clear();
}