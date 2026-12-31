import { connect as tlsConnect, type TLSSocket } from "node:tls";
import type { TlsProbeResult } from "./tls-url.js";

export const TLS_PROBE_TIMEOUT_MS = 20_000;

export function readTlsProbeFromSocket(socket: TLSSocket): TlsProbeResult {
  const cipherObj = socket.getCipher();
  const protocol = socket.getProtocol() ?? "";
  const cipher = cipherObj?.standardName || cipherObj?.name || "";
  const cert = socket.getPeerX509Certificate();
  let certKeyType = "";
  let certBits: number | undefined;
  let certNamedCurve: string | undefined;
  let certSubject = "";
  if (cert) {
    certSubject = cert.subject;
    certKeyType = cert.publicKey.asymmetricKeyType ?? "";
    certBits = cert.publicKey.asymmetricKeyDetails?.modulusLength;
    certNamedCurve = cert.publicKey.asymmetricKeyDetails?.namedCurve;
  }
  return { protocol, cipher, certSubject, certKeyType, certBits, certNamedCurve };
}

export function upgradeSocketToTls(
  socket: import("node:net").Socket,
  opts: { host: string; servername: string },
): Promise<TlsProbeResult> {
  return new Promise((resolve, reject) => {
    const tlsSocket = tlsConnect({
      socket,
      servername: opts.servername,
      rejectUnauthorized: false,
    });
    const timer = setTimeout(() => {
      tlsSocket.destroy();
      reject(new Error("TLS upgrade timed out"));
    }, TLS_PROBE_TIMEOUT_MS);
    const fail = (err: Error) => {
      clearTimeout(timer);
      reject(err);
    };
    tlsSocket.once("error", (err) => fail(err instanceof Error ? err : new Error(String(err))));
    tlsSocket.once("secureConnect", () => {
      clearTimeout(timer);
      try {
        const probe = readTlsProbeFromSocket(tlsSocket);
        tlsSocket.end();
        resolve(probe);
      } catch (err) {
        tlsSocket.destroy();
        fail(err instanceof Error ? err : new Error(String(err)));
      }
    });
  });
}