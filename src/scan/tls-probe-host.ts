/** RFC 2606 / local — not organizational TLS inventory. */
export function isReservedTlsDocumentationHost(hostname: string): boolean {
  const h = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!h) return false;
  if (h === "localhost" || h.endsWith(".localhost")) return true;
  if (h === "127.0.0.1" || h === "::1" || h === "0:0:0:0:0:0:0:1") return true;
  if (h === "example.com" || h === "example.org" || h === "example.net") return true;
  if (h.endsWith(".example.com") || h.endsWith(".example.org") || h.endsWith(".example.net")) {
    return true;
  }
  if (h === "test" || h === "invalid") return true;
  return false;
}