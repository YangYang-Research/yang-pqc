import { readdir } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { SKIP_DIR_NAMES } from "./io.js";
import { isWithinScanRoot } from "./scan-root.js";
import type { ScanPathProgress } from "./progress.js";

export type WalkAccept = (ctx: { absPath: string; name: string; depth: number }) => boolean;

/**
 * Parallel directory walk: each directory fans out with Promise.all (sibling subtrees overlap).
 */
export async function walkFilesParallel(
  root: string,
  accept: WalkAccept,
  opts?: { maxDepth?: number; onPath?: ScanPathProgress },
): Promise<string[]> {
  const absRoot = resolve(root);
  const maxDepth = opts?.maxDepth ?? 10;
  const out: string[] = [];

  async function walkDir(dir: string, depth: number): Promise<void> {
    if (depth > maxDepth) return;
    const dirRel = relative(absRoot, dir).replaceAll("\\", "/") || ".";
    opts?.onPath?.(dirRel);
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    const subdirs: string[] = [];
    for (const ent of entries) {
      const absPath = join(dir, ent.name);
      if (ent.isDirectory()) {
        if (SKIP_DIR_NAMES.has(ent.name)) continue;
        if (ent.isSymbolicLink()) continue;
        if (!isWithinScanRoot(absRoot, absPath)) continue;
        subdirs.push(absPath);
        continue;
      }
      if (!ent.isFile()) continue;
      if (!isWithinScanRoot(absRoot, absPath)) continue;
      if (accept({ absPath, name: ent.name, depth })) {
        out.push(absPath);
        opts?.onPath?.(relative(absRoot, absPath).replaceAll("\\", "/"));
      }
    }
    await Promise.all(subdirs.map((d) => walkDir(d, depth + 1)));
  }

  await walkDir(absRoot, 0);
  return out;
}