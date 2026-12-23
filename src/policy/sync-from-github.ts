import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { policyDir, userPolicyDir } from "../paths.js";
import {
  formatPolicyCount,
  localPolicyTreeMatchesManifest,
  parsePolicyManifest,
  policyPackCount,
  POLICY_MANIFEST_FILENAME,
  renderPolicyManifest,
  sha384Hex,
  type PolicyManifest,
} from "./manifest.js";

export const POLICY_UPSTREAM_REPO = "YangYang-Research/yang-pqc";
export const POLICY_UPSTREAM_BRANCH = "main";
export const POLICY_UPSTREAM_PREFIX = "policy/";

const FETCH_TIMEOUT_MS = 120_000;
const DOWNLOAD_CONCURRENCY = 8;

function rawGithubUrl(
  repoPath: string,
  repo = POLICY_UPSTREAM_REPO,
  branch = POLICY_UPSTREAM_BRANCH,
): string {
  return `https://raw.githubusercontent.com/${repo}/${branch}/${repoPath}`;
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: { "User-Agent": "yang-pqc-policy-update" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.text();
}

export async function fetchPolicyManifest(
  repo = POLICY_UPSTREAM_REPO,
  branch = POLICY_UPSTREAM_BRANCH,
): Promise<PolicyManifest> {
  const url = rawGithubUrl(`${POLICY_UPSTREAM_PREFIX}${POLICY_MANIFEST_FILENAME}`, repo, branch);
  const text = await fetchText(url);
  return parsePolicyManifest(text);
}

export async function downloadPolicyBlobBytes(
  relativePath: string,
  repo = POLICY_UPSTREAM_REPO,
  branch = POLICY_UPSTREAM_BRANCH,
): Promise<Buffer> {
  const repoPath = `${POLICY_UPSTREAM_PREFIX}${relativePath}`;
  const res = await fetch(rawGithubUrl(repoPath, repo, branch), {
    headers: { "User-Agent": "yang-pqc-policy-update" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${repoPath}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function mapPool<T, R>(
  items: readonly T[],
  concurrency: number,
  fn: (item: T, index: number) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= items.length) break;
      results[i] = await fn(items[i]!, i);
    }
  });
  await Promise.all(workers);
  return results;
}

export type PolicySyncPhase = "resolve-manifest" | "install";

export interface PolicySyncHooks {
  onPhaseStart?: (phase: PolicySyncPhase) => void;
  onPhaseDone?: (phase: PolicySyncPhase, detail?: string) => void;
  onPhaseFail?: (phase: PolicySyncPhase, message: string) => void;
}

export interface PolicySyncResult {
  destDir: string;
  files: string[];
  branch: string;
  repo: string;
  activePolicyDir: string;
  manifest: PolicyManifest;
  /** Remote manifest matched local policy; install phase skipped. */
  unchanged: boolean;
}

/** Download `policy/` from GitHub into `~/.yang-pqc/policy` (or `YANG_PQC_POLICY_DIR`). */
export async function syncPolicyFromGitHub(opts?: {
  repo?: string;
  branch?: string;
  destDir?: string;
  hooks?: PolicySyncHooks;
}): Promise<PolicySyncResult> {
  const repo = opts?.repo ?? POLICY_UPSTREAM_REPO;
  const branch = opts?.branch ?? POLICY_UPSTREAM_BRANCH;
  const destRoot = opts?.destDir ?? userPolicyDir();
  const hooks = opts?.hooks;
  let phase: PolicySyncPhase | null = null;

  try {
    phase = "resolve-manifest";
    hooks?.onPhaseStart?.(phase);
    const manifest = await fetchPolicyManifest(repo, branch);
    hooks?.onPhaseDone?.(phase, formatPolicyCount(policyPackCount(manifest)));

    const unchanged = localPolicyTreeMatchesManifest(destRoot, manifest);

    phase = "install";
    hooks?.onPhaseStart?.(phase);

    if (unchanged) {
      const paths = manifest.files.map((f) => f.path).sort((a, b) => a.localeCompare(b));
      hooks?.onPhaseDone?.(
        phase,
        `${formatPolicyCount(policyPackCount(manifest))}, up to date`,
      );
      return {
        destDir: destRoot,
        files: paths,
        branch,
        repo,
        activePolicyDir: policyDir(),
        manifest,
        unchanged: true,
      };
    }

    rmSync(destRoot, { recursive: true, force: true });
    mkdirSync(destRoot, { recursive: true });
    writeFileSync(join(destRoot, POLICY_MANIFEST_FILENAME), renderPolicyManifest(manifest));

    const written = await mapPool(manifest.files, DOWNLOAD_CONCURRENCY, async (entry) => {
      const bytes = await downloadPolicyBlobBytes(entry.path, repo, branch);
      const hash = sha384Hex(bytes);
      if (hash !== entry.sha384.toLowerCase()) {
        throw new Error(`Checksum mismatch for ${entry.path}`);
      }
      if (entry.bytes !== bytes.length) {
        throw new Error(`Size mismatch for ${entry.path}`);
      }
      const dest = join(destRoot, entry.path);
      mkdirSync(dirname(dest), { recursive: true });
      writeFileSync(dest, bytes);
      return entry.path;
    });
    written.sort((a, b) => a.localeCompare(b));
    hooks?.onPhaseDone?.(phase, formatPolicyCount(policyPackCount(manifest)));

    return {
      destDir: destRoot,
      files: written,
      branch,
      repo,
      activePolicyDir: policyDir(),
      manifest,
      unchanged: false,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (phase) hooks?.onPhaseFail?.(phase, message);
    throw err instanceof Error ? err : new Error(message);
  }
}