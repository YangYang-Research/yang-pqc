export type TlsConnectMode = "direct" | "starttls-smtp" | "starttls-imap" | "starttls-postgres";

export interface ParsedTlsTarget {
  host: string;
  port: number;
  sni: string;
  display: string;
  mode: TlsConnectMode;
}

function defaultPort(proto: string): number {
  switch (proto) {
    case "https:":
      return 443;
    case "http:":
      return 80;
    case "smtp:":
      return 587;
    case "smtps:":
      return 465;
    case "imap:":
      return 143;
    case "imaps:":
      return 993;
    case "postgres:":
    case "postgresql:":
      return 5432;
    default:
      return 443;
  }
}

function modeForProtocol(proto: string): TlsConnectMode {
  if (proto === "smtp:") return "starttls-smtp";
  if (proto === "imap:") return "starttls-imap";
  if (proto === "postgres:" || proto === "postgresql:") return "starttls-postgres";
  return "direct";
}

/** Parse `-u` targets: https, smtp/imap/postgres STARTTLS, implicit TLS (smtps/imaps). */
export function parseTlsScanUrl(input: string): ParsedTlsTarget {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Empty URL");
  const href = /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed) ? trimmed : `https://${trimmed}`;
  let u: URL;
  try {
    u = new URL(href);
  } catch {
    throw new Error(`Invalid URL: ${input}`);
  }
  const allowed = new Set([
    "https:",
    "http:",
    "smtp:",
    "smtps:",
    "imap:",
    "imaps:",
    "postgres:",
    "postgresql:",
  ]);
  if (!allowed.has(u.protocol)) {
    throw new Error(`Unsupported URL scheme (use http(s), smtp(s), imap(s), postgres): ${input}`);
  }
  const host = u.hostname;
  if (!host) throw new Error(`URL missing host: ${input}`);
  const port = u.port ? Number(u.port) : defaultPort(u.protocol);
  if (!Number.isFinite(port) || port < 1 || port > 65535) {
    throw new Error(`Invalid port in URL: ${input}`);
  }
  let mode = modeForProtocol(u.protocol);
  if (u.protocol === "smtps:" || u.protocol === "imaps:" || u.protocol === "https:") {
    mode = "direct";
  }
  const display =
    !u.port && (u.protocol === "https:" || u.protocol === "http:")
      ? `${u.protocol}//${host}${u.pathname === "/" ? "" : u.pathname}`
      : `${u.protocol}//${host}:${port}${u.pathname === "/" ? "" : u.pathname}`;
  return { host, port, sni: host, display, mode };
}