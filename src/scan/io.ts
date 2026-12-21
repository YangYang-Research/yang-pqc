import { closeSync, fstatSync, openSync, readSync } from "node:fs";
import { DEFAULT_EXCLUDE_GLOBS } from "./excludes.js";

/** Skip dirs aligned with ripgrep excludes. */
export const SKIP_DIR_NAMES = new Set(
  DEFAULT_EXCLUDE_GLOBS.map((g) => g.replace(/^\*\*\//, "").replace(/\/\*\*$/, "")),
);

/** Text scans skip larger files (bundles/minified). */
export const MAX_TEXT_FILE_BYTES = 2 * 1024 * 1024;

/** Binary probe — first slice only (no full-file read when over limit). */
export const FILE_PROBE_BYTES = 512;

export function isBinaryProbe(buf: Buffer): boolean {
  if (buf.includes(0)) return true;
  let nonText = 0;
  for (let i = 0; i < buf.length; i++) {
    const c = buf[i];
    if (c === 9 || c === 10 || c === 13 || (c >= 32 && c < 127)) continue;
    if (c >= 128) continue;
    nonText++;
  }
  return nonText > buf.length * 0.3;
}

export type BoundedRead =
  | { ok: true; text: string; size: number }
  | { ok: false; reason: "size" | "binary" | "io"; size?: number };

export type BoundedBytes =
  | { ok: true; buf: Buffer; size: number }
  | { ok: false; reason: "size" | "binary" | "io"; size?: number };

/** Single disk read. Text and buffer views share this result. */
export function readFileBytesBounded(absPath: string, maxBytes = MAX_TEXT_FILE_BYTES): BoundedBytes {
  let fd: number;
  try {
    fd = openSync(absPath, "r");
  } catch {
    return { ok: false, reason: "io" };
  }
  try {
    const st = fstatSync(fd);
    if (st.size > maxBytes) return { ok: false, reason: "size", size: st.size };
    const probeLen = Math.min(FILE_PROBE_BYTES, st.size);
    const probe = Buffer.alloc(probeLen);
    readSync(fd, probe, 0, probeLen, 0);
    if (isBinaryProbe(probe)) return { ok: false, reason: "binary", size: st.size };
    if (st.size === probeLen) return { ok: true, buf: probe, size: st.size };
    const rest = Buffer.alloc(st.size - probeLen);
    readSync(fd, rest, 0, rest.length, probeLen);
    return { ok: true, buf: Buffer.concat([probe, rest]), size: st.size };
  } catch {
    return { ok: false, reason: "io" };
  } finally {
    closeSync(fd);
  }
}

/** Bounded read with head probe (avoids loading huge/binary blobs into JS). */
export function readFileTextBounded(absPath: string, maxBytes = MAX_TEXT_FILE_BYTES): BoundedRead {
  const bytes = readFileBytesBounded(absPath, maxBytes);
  if (!bytes.ok) return bytes;
  return { ok: true, text: bytes.buf.toString("utf8"), size: bytes.size };
}

export function readFileBufferBounded(absPath: string, maxBytes = MAX_TEXT_FILE_BYTES): Buffer | null {
  const bytes = readFileBytesBounded(absPath, maxBytes);
  return bytes.ok ? bytes.buf : null;
}