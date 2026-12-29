const CODE_LIKE_ALGORITHM =
  /return\s|;|\)\.|\.update\(|createHash|createHmac|SignJWT|setProtectedHeader|\.digest\(/i;

function normalizeAlgorithmToken(raw: string): string {
  const token = raw.trim();
  const lower = token.toLowerCase().replace(/-/g, "");
  const hashes: Record<string, string> = {
    sha1: "SHA-1",
    sha256: "SHA-256",
    sha384: "SHA-384",
    sha512: "SHA-512",
  };
  if (hashes[lower]) return hashes[lower];
  if (/^hs\d{3}$/i.test(token)) return token.toUpperCase();
  if (/^rs\d{3}$/i.test(token)) return token.toUpperCase();
  if (/^es\d{3}$/i.test(token)) return token.toUpperCase();
  if (/^ps\d{3}$/i.test(token)) return token.toUpperCase();
  return token;
}

function extractAlgorithmNames(raw: string): string[] {
  const found = new Set<string>();
  const patterns = [
    /createHash\s*\(\s*["']([^"']+)["']/gi,
    /createHmac\s*\(\s*["']([^"']+)["']/gi,
    /(?:^|[,{]\s*)alg:\s*["']([^"']+)["']/gi,
    /setProtectedHeader\s*\(\s*\{\s*alg:\s*["']([^"']+)["']/gi,
    /(?:algorithm|digest|hash)\s*[:=]\s*["']([^"']+)["']/gi,
  ];
  for (const re of patterns) {
    re.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = re.exec(raw)) !== null) {
      found.add(normalizeAlgorithmToken(match[1]));
    }
  }
  if (found.size === 0) {
    const quoted = raw.matchAll(
      /["'](sha-?\d{3}|hs\d{3}|rs\d{3}|es\d{3}|ml-kem-\d+|ml-dsa-\d+)["']/gi,
    );
    for (const m of quoted) found.add(normalizeAlgorithmToken(m[1]));
  }
  return [...found];
}

/** Compact algorithm label when scan match/snippet is source code or a long dep summary. */
export function summarizeFindingAlgorithm(raw: string): string {
  const text = raw.trim();
  if (!text) return text;
  if (text.includes(":") && text.includes("·")) {
    const head = text.split("·")[0]?.trim();
    const colon = head?.indexOf(":");
    if (colon !== undefined && colon >= 0 && head) {
      const role = head.slice(0, colon).trim();
      const algs = head.slice(colon + 1).trim();
      if (role && algs && !CODE_LIKE_ALGORITHM.test(text)) {
        return algs;
      }
    }
  }
  const extracted = extractAlgorithmNames(text);
  if (extracted.length > 0) return extracted.join(", ");
  if (!CODE_LIKE_ALGORITHM.test(text) && text.length <= 80) return text;
  return text.length > 80 ? `${text.slice(0, 77)}…` : text;
}