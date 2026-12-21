import { createHash } from "node:crypto";

export function hashBufferSha384(buf: Buffer): string {
  return createHash("sha384").update(buf).digest("hex");
}

export function hashTextSha384(text: string): string {
  return createHash("sha384").update(text).digest("hex");
}

/** Content-addressable scan results (duplicate vendor trees hit once). */
export class ScanContentCache {
  private readonly store = new Map<string, unknown>();

  get<T>(key: string): T | undefined {
    return this.store.get(key) as T | undefined;
  }

  set<T>(key: string, value: T): void {
    this.store.set(key, value);
  }
}