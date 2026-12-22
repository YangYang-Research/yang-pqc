/** User `--exclude` patterns against repo-relative paths (POSIX `/`). */

function escapeRegex(ch: string): string {
  return ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
}

function globToRegExp(glob: string): RegExp {
  let g = glob.replaceAll("\\", "/").trim();
  if (g.startsWith("./")) g = g.slice(2);
  if (!g) return /^$/;

  if (!/[?*]/.test(g)) {
    const esc = escapeRegex(g).replace(/\/$/, "");
    return new RegExp(`^${esc}(/.*)?$`);
  }

  let i = 0;
  let out = "^";
  while (i < g.length) {
    const c = g[i]!;
    if (c === "*") {
      if (g[i + 1] === "*") {
        if (g[i + 2] === "/") {
          out += "(?:.*/)?";
          i += 3;
        } else {
          out += ".*";
          i += 2;
        }
      } else {
        out += "[^/]*";
        i++;
      }
      continue;
    }
    if (c === "?") {
      out += "[^/]";
      i++;
      continue;
    }
    out += escapeRegex(c);
    i++;
  }
  out += "$";
  return new RegExp(out);
}

export function normalizeExcludePattern(pattern: string): string {
  return pattern.replaceAll("\\", "/").trim();
}

export function pathMatchesExclude(relPath: string, pattern: string): boolean {
  const norm = relPath.replaceAll("\\", "/").replace(/^\/+/, "");
  const pat = normalizeExcludePattern(pattern);
  if (!pat) return false;
  return globToRegExp(pat).test(norm);
}

export function parseExcludeCliArgs(values: readonly string[]): string[] {
  const out: string[] = [];
  for (const v of values) {
    for (const part of v.split(",")) {
      const t = normalizeExcludePattern(part);
      if (t) out.push(t);
    }
  }
  return out;
}

export function buildExcludeMatcher(patterns: readonly string[]): (relPath: string) => boolean {
  const normalized = patterns.map(normalizeExcludePattern).filter(Boolean);
  if (!normalized.length) return () => false;
  return (relPath: string) => normalized.some((p) => pathMatchesExclude(relPath, p));
}

/** Directory basename to skip during walk (patterns without `/` or `**`). */
export function excludeDirNames(patterns: readonly string[]): Set<string> {
  const names = new Set<string>();
  for (const p of patterns) {
    const t = normalizeExcludePattern(p);
    if (!t || t.includes("/") || /[*?]/.test(t)) continue;
    names.add(t.replace(/\/$/, ""));
  }
  return names;
}