import { connect as netConnect } from "node:net";
import { upgradeSocketToTls, TLS_PROBE_TIMEOUT_MS } from "./tls-socket.js";
import type { TlsProbeResult } from "./tls-url.js";

function withTimeout<T>(ms: number, work: () => Promise<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("STARTTLS timed out")), ms);
    work()
      .then((v) => {
        clearTimeout(timer);
        resolve(v);
      })
      .catch((e) => {
        clearTimeout(timer);
        reject(e);
      });
  });
}

function readLines(socket: import("node:net").Socket, until: (line: string) => boolean): Promise<string[]> {
  return new Promise((resolve, reject) => {
    const lines: string[] = [];
    let buf = "";
    const onData = (chunk: Buffer) => {
      buf += chunk.toString("utf8");
      let idx: number;
      while ((idx = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, idx).replace(/\r$/, "");
        buf = buf.slice(idx + 1);
        lines.push(line);
        if (until(line)) {
          cleanup();
          resolve(lines);
          return;
        }
      }
    };
    const onErr = (err: Error) => {
      cleanup();
      reject(err);
    };
    const cleanup = () => {
      socket.off("data", onData);
      socket.off("error", onErr);
    };
    socket.on("data", onData);
    socket.on("error", onErr);
  });
}

export async function probeSmtpStartTls(host: string, port: number): Promise<TlsProbeResult> {
  return withTimeout(TLS_PROBE_TIMEOUT_MS, async () => {
    const socket = netConnect({ host, port });
    await new Promise<void>((res, rej) => socket.once("connect", res).once("error", rej));
    await readLines(socket, (l) => /^220/.test(l));
    socket.write(`EHLO yang-pqc.local\r\n`);
    await readLines(socket, (l) => /^250[ -]/.test(l) && !l.startsWith("250-"));
    socket.write("STARTTLS\r\n");
    await readLines(socket, (l) => /^220/.test(l));
    return upgradeSocketToTls(socket, { host, servername: host });
  });
}

export async function probeImapStartTls(host: string, port: number): Promise<TlsProbeResult> {
  return withTimeout(TLS_PROBE_TIMEOUT_MS, async () => {
    const socket = netConnect({ host, port });
    await new Promise<void>((res, rej) => socket.once("connect", res).once("error", rej));
    await readLines(socket, (l) => /^(?:\*|\+) OK/i.test(l) || /^\* OK/i.test(l));
    socket.write("a001 CAPABILITY\r\n");
    await readLines(socket, (l) => /^a001 OK/i.test(l));
    socket.write("a002 STARTTLS\r\n");
    await readLines(socket, (l) => /^a002 OK/i.test(l));
    return upgradeSocketToTls(socket, { host, servername: host });
  });
}

export async function probePostgresStartTls(host: string, port: number): Promise<TlsProbeResult> {
  return withTimeout(TLS_PROBE_TIMEOUT_MS, async () => {
    const socket = netConnect({ host, port });
    await new Promise<void>((res, rej) => socket.once("connect", res).once("error", rej));
    const req = Buffer.alloc(8);
    req.writeInt32BE(8, 0);
    req.writeInt32BE(80877103, 4);
    socket.write(req);
    const resp = await new Promise<Buffer>((resolve, reject) => {
      socket.once("data", (d) => resolve(d));
      socket.once("error", reject);
    });
    const code = resp[0];
    if (code !== 0x53) throw new Error(`PostgreSQL SSL not offered (byte ${String(code)})`);
    return upgradeSocketToTls(socket, { host, servername: host });
  });
}