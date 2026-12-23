import { createHash } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { parse } from "yaml";

export const POLICY_MANIFEST_FILENAME = "policy.manifest";

export interface PolicyManifestFileEntry {
  path: string;
  version: number;
  sha384: string;
  bytes: number;
}

export interface PolicyManifest {
  version: 1;
  files: PolicyManifestFileEntry[];
}

export function sha384Hex(content: string | Buffer): string {
  return createHash("sha384").update(content).digest("hex");
}

export function parsePolicyManifest(raw: string): PolicyManifest {
  let doc: unknown;
  try {
    doc = JSON.parse(raw) as unknown;
  } catch {
    throw new Error("policy.manifest is not valid JSON");
  }
  if (!doc || typeof doc !== "object") {
    throw new Error("policy.manifest must be a JSON object");
  }
  const version = (doc as PolicyManifest).version;
  if (version !== 1) {
    throw new Error(`Unsupported policy.manifest version: ${String(version)}`);
  }
  const files = (doc as PolicyManifest).files;
  if (!Array.isArray(files) || files.length === 0) {
    throw new Error("policy.manifest must list at least one file");
  }
  for (const entry of files) {
    if (!entry?.path || typeof entry.path !== "string") {
      throw new Error("policy.manifest entry missing path");
    }
    if (entry.path.includes("..") || entry.path.startsWith("/")) {
      throw new Error(`Invalid manifest path: ${entry.path}`);
    }
    if (typeof entry.sha384 !== "string" || !/^[a-f0-9]{96}$/i.test(entry.sha384)) {
      throw new Error(`Invalid sha384 for ${entry.path}`);
    }
    if (
      typeof entry.version !== "number" ||
      !Number.isInteger(entry.version) ||
      entry.version < 1
    ) {
      throw new Error(`Invalid version for ${entry.path}`);
    }
  }
  return doc as PolicyManifest;
}

function collectPolicyFiles(policyRoot: string, dir: string, out: string[]): void {
  for (const name of readdirSync(dir).sort()) {
    const abs = join(dir, name);
    const st = statSync(abs);
    if (st.isDirectory()) {
      collectPolicyFiles(policyRoot, abs, out);
      continue;
    }
    if (!st.isFile()) continue;
    const rel = relative(policyRoot, abs).split("\\").join("/");
    if (rel === POLICY_MANIFEST_FILENAME) continue;
    out.push(rel);
  }
}

export function readPolicyYamlVersion(policyRoot: string, relPath: string): number {
  const text = readFileSync(join(policyRoot, relPath), "utf8");
  const doc = parse(text) as { version?: unknown };
  if (typeof doc.version === "number" && Number.isInteger(doc.version) && doc.version >= 1) {
    return doc.version;
  }
  throw new Error(`Policy file missing top-level version: ${relPath}`);
}

/** Build manifest from a local `policy/` tree (publish / CI). */
export function buildPolicyManifest(policyRoot: string): PolicyManifest {
  const paths: string[] = [];
  collectPolicyFiles(policyRoot, policyRoot, paths);
  const files: PolicyManifestFileEntry[] = paths.map((path) => {
    const buf = readFileSync(join(policyRoot, path));
    return {
      path,
      version: readPolicyYamlVersion(policyRoot, path),
      sha384: sha384Hex(buf),
      bytes: buf.length,
    };
  });
  files.sort((a, b) => a.path.localeCompare(b.path));
  return { version: 1, files };
}

export function renderPolicyManifest(manifest: PolicyManifest): string {
  return `${JSON.stringify(manifest, null, 2)}\n`;
}