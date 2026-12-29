import type { InfraDirective, InfraProduct } from "./types.js";

function lineDirective(
  relPath: string,
  product: InfraProduct,
  lineNo: number,
  line: string,
  directive: string,
  value: string,
): InfraDirective {
  return {
    relPath,
    line: lineNo,
    product,
    directive,
    value,
    snippet: line.trim().slice(0, 200),
  };
}

export function parseNginxConf(relPath: string, text: string): InfraDirective[] {
  const out: InfraDirective[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const m =
      /^\s*(ssl_protocols|ssl_ciphers|ssl_prefer_server_ciphers|ssl_ecdh_curve)\s+([^;]+);/i.exec(
        line,
      );
    if (m) out.push(lineDirective(relPath, "nginx", i + 1, line, m[1]!.toLowerCase(), m[2]!.trim()));
  }
  return out;
}

export function parseApacheConf(relPath: string, text: string): InfraDirective[] {
  const out: InfraDirective[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const m = /^\s*(SSLEngine|SSLProtocol|SSLCipherSuite|SSLHonorCipherOrder)\s+(.+)$/i.exec(line);
    if (m) out.push(lineDirective(relPath, "apache", i + 1, line, m[1]!, m[2]!.trim()));
  }
  return out;
}

export function parseEnvoyYaml(relPath: string, text: string): InfraDirective[] {
  const out: InfraDirective[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const m =
      /^\s*(min_protocol_version|max_protocol_version|cipher_suites|tls_minimum_protocol_version|tls_maximum_protocol_version):\s*["']?([^"']+)/i.exec(
        line,
      );
    if (m) {
      out.push(lineDirective(relPath, "envoy", i + 1, line, m[1]!, m[2]!.trim()));
    }
  }
  return out;
}

export function parseCaddyfile(relPath: string, text: string): InfraDirective[] {
  const out: InfraDirective[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const m = /^\s*(tls|protocols|ciphers)\s+(.+)$/i.exec(line);
    if (m) out.push(lineDirective(relPath, "caddy", i + 1, line, m[1]!.toLowerCase(), m[2]!.trim()));
    const proto = /^\s*protocols\s+(.+)$/i.exec(line);
    if (proto) {
      out.push(lineDirective(relPath, "caddy", i + 1, line, "protocols", proto[1]!.trim()));
    }
  }
  return out;
}

export function parseJavaTls(relPath: string, text: string): InfraDirective[] {
  const out: InfraDirective[] = [];
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const props = /^\s*(jdk\.tls\.[^\s=]+)\s*=\s*(.+)$/.exec(line);
    if (props) {
      out.push(lineDirective(relPath, "java", i + 1, line, props[1]!, props[2]!.trim()));
    }
  }
  return out;
}

export function parseInfraFile(relPath: string, product: InfraProduct, text: string): InfraDirective[] {
  switch (product) {
    case "nginx":
      return parseNginxConf(relPath, text);
    case "apache":
      return parseApacheConf(relPath, text);
    case "envoy":
      return parseEnvoyYaml(relPath, text);
    case "caddy":
      return parseCaddyfile(relPath, text);
    case "java":
      return parseJavaTls(relPath, text);
    default:
      return [];
  }
}