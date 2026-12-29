/** Whether `-u` target is SSH KEX probe (ssh://). */
export function isSshUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  try {
    const href = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed) ? trimmed : `ssh://${trimmed}`;
    const u = new URL(href);
    return u.protocol === "ssh:";
  } catch {
    return false;
  }
}

/** `-u` entries that are not ssh:// (TLS, STARTTLS, JWKS seeds). */
export function tlsUrlsOnly(urls: string[] | undefined): string[] {
  if (!urls?.length) return [];
  return urls.map((u) => u.trim()).filter((u) => u && !isSshUrl(u));
}

/** SSH KEX targets from `-u ssh://…` entries. */
export function resolveSshUrls(urlInputs: string[] | undefined): string[] {
  const set = new Set<string>();
  for (const raw of urlInputs ?? []) {
    const t = raw.trim();
    if (t && isSshUrl(t)) set.add(t);
  }
  return [...set];
}

/** Whether `-u` target is HTTPS/HTTP (eligible for JWKS on same host). */
export function isWebHttpsUrl(input: string): boolean {
  const trimmed = input.trim();
  if (!trimmed) return false;
  try {
    const href = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
    const u = new URL(href);
    return u.protocol === "https:" || u.protocol === "http:";
  } catch {
    return false;
  }
}

/** Normalize to issuer-style URL for OIDC discovery / JWKS. */
export function jwksSeedFromWebUrl(input: string): string {
  const trimmed = input.trim();
  const href = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
  const u = new URL(href);
  const origin = `${u.protocol}//${u.hostname}${u.port ? `:${u.port}` : ""}`;
  return origin;
}

/** JWKS probes for every `https`/`http` `-u` target. */
export function resolveJwksUrls(tlsUrls: string[] | undefined): string[] {
  const set = new Set<string>();
  for (const raw of tlsUrls ?? []) {
    if (!isWebHttpsUrl(raw)) continue;
    set.add(jwksSeedFromWebUrl(raw));
  }
  return [...set];
}