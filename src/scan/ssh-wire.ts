import { connect as netConnect } from "node:net";
import { SocketBuffer } from "./socket-buffer.js";

const WIRE_TIMEOUT_MS = 10_000;

async function readSshPacketPayload(reader: SocketBuffer): Promise<Buffer> {
  const head = await reader.readExact(4);
  const packetLen = head.readUInt32BE(0);
  const body = await reader.readExact(packetLen);
  const paddingLen = body[0]!;
  return body.subarray(1, body.length - paddingLen);
}

function readNameList(payload: Buffer, offset: number): { names: string[]; next: number } {
  const len = payload.readUInt32BE(offset);
  const start = offset + 4;
  const end = start + len;
  const raw = payload.subarray(start, end).toString("utf8");
  const names = raw.split(",").map((s) => s.trim()).filter(Boolean);
  return { names, next: end };
}

/** Parse SSH_MSG_KEXINIT payload (first byte 20). */
export function parseServerKexInitPayload(payload: Buffer): string[] {
  if (payload[0] !== 20) throw new Error(`Expected SSH_MSG_KEXINIT (20), got ${payload[0]}`);
  let off = 1 + 16;
  const kex = readNameList(payload, off);
  return kex.names;
}

export async function fetchServerKexAlgorithmsWire(host: string, port: number): Promise<string[]> {
  const socket = netConnect({ host, port });
  await new Promise<void>((res, rej) => {
    const timer = setTimeout(() => {
      socket.destroy();
      rej(new Error("SSH wire probe timed out"));
    }, WIRE_TIMEOUT_MS);
    socket.once("connect", () => {
      clearTimeout(timer);
      res();
    });
    socket.once("error", (e) => {
      clearTimeout(timer);
      rej(e);
    });
  });

  const reader = new SocketBuffer(socket);
  try {
    const banner = await reader.readLine();
    if (!/^SSH-1\.99-|^SSH-2\.0-/.test(banner)) {
      throw new Error("Not an SSH server banner");
    }
    socket.write("SSH-2.0-yang-pqc_1.0\r\n");
    for (let i = 0; i < 8; i++) {
      const payload = await readSshPacketPayload(reader);
      if (payload[0] === 20) return parseServerKexInitPayload(payload);
    }
    throw new Error("No SSH_MSG_KEXINIT from server");
  } finally {
    socket.destroy();
  }
}