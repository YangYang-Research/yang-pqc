/** Parse commonName from an X.509 subject DN string. */
export function commonNameFromSubjectDn(subject: string): string | undefined {
  const trimmed = subject.trim();
  if (!trimmed) return undefined;
  const m = /(?:^|,\s*)CN=([^,]+)/i.exec(trimmed);
  return m?.[1]?.trim();
}

/** Human-readable snippet for live TLS leaf certificate findings. */
export function formatLiveTlsCertSnippet(subject: string, keyLabel: string): string {
  const cn = commonNameFromSubjectDn(subject);
  const host = cn ?? (subject.replace(/\s+/g, " ").trim() || "unknown host");
  return `Server certificate · ${keyLabel} · ${host}`;
}

/** PEM / material scan cert rows (subject DN from X509Certificate). */
export function formatEmbeddedCertSnippet(subject: string, keyLabel: string): string {
  const cn = commonNameFromSubjectDn(subject);
  if (cn) return `X.509 certificate · ${keyLabel} · CN ${cn}`;
  const flat = subject.replace(/\s+/g, " ").trim();
  return flat ? `X.509 certificate · ${keyLabel} · ${flat.slice(0, 120)}` : `X.509 certificate · ${keyLabel}`;
}