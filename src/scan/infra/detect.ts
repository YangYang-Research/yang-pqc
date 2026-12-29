import { basename } from "node:path";
import type { InfraProduct } from "./types.js";

export function detectInfraProduct(relPath: string, textHead: string): InfraProduct | null {
  const name = basename(relPath).toLowerCase();
  const low = relPath.toLowerCase();

  if (name === "caddyfile" || low.endsWith("/caddyfile")) return "caddy";
  if (name === "java.security" || name.endsWith(".security") || name === "java.policy") return "java";
  if (name === "httpd.conf" || name.startsWith("apache2") || /\/apache2\//.test(low)) return "apache";
  if (name.includes("envoy") && (name.endsWith(".yaml") || name.endsWith(".yml"))) return "envoy";
  if (
    name.endsWith(".conf") &&
    (/nginx/.test(low) ||
      name === "nginx.conf" ||
      /\bupstream\b/.test(textHead) ||
      /\bserver\s*\{/.test(textHead))
  ) {
    return "nginx";
  }
  if (name === "nginx.conf" || low.includes("/nginx/")) return "nginx";
  if (/\bSSLEngine\b/.test(textHead) || /\bSSLProtocol\b/.test(textHead)) return "apache";
  if (/\btls_params:\b/.test(textHead) || /\btransport_socket:\b/.test(textHead)) return "envoy";
  if (/\btls\s*\{/.test(textHead) || /\breverse_proxy\b/.test(textHead)) return "caddy";
  if (/\bjdk\.tls\./.test(textHead)) return "java";
  return null;
}