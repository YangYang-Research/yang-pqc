import {
  readFileBytesBounded,
  type BoundedBytes,
  type BoundedRead,
} from "./io.js";

/** One disk read per path. Text scanners decode the same buffer. */
export class ScanFileStore {
  private readonly byPath = new Map<string, BoundedBytes>();

  getBytes(absPath: string): BoundedBytes {
    const hit = this.byPath.get(absPath);
    if (hit) return hit;
    const read = readFileBytesBounded(absPath);
    this.byPath.set(absPath, read);
    return read;
  }

  getText(absPath: string): BoundedRead {
    const bytes = this.getBytes(absPath);
    if (!bytes.ok) return bytes;
    return { ok: true, text: bytes.buf.toString("utf8"), size: bytes.size };
  }

  getBuffer(absPath: string): Buffer | null {
    const bytes = this.getBytes(absPath);
    return bytes.ok ? bytes.buf : null;
  }
}