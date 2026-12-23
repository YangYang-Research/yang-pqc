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

const GITHUB_FETCH_HEADERS = {
  "User-Agent": "yang-pqc-policy-update",
  "Cache-Control": "no-cache",
  Pragma: "no-cache",
} as const;

/** Pin raw fetches to an exact commit (bypasses branch CDN staleness on raw.githubusercontent.com). */
export async function resolveUpstreamRefSha(
  repo = POLICY_UPSTREAM_REPO,
  branch = POLICY_UPSTREAM_BRANCH,
): Promise<string> {
  const override = process.env.YANG_PQC_POLICY_REF?.trim();
  if (override) return override;

  const url = `https://api.github.com/repos/${repo}/commits/${encodeURIComponent(branch)}`;
  const res = await fetch(url, {
    headers: {
      ...GITHUB_FETCH_HEADERS,
      Accept: "application/vnd.github+json",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`GitHub commit resolve failed (${res.status}): ${body.slice(0, 200)}`);
  }
  const data = (await res.json()) as { sha?: string };
  if (!data.sha) {
    throw new Error(`GitHub commit resolve missing sha for ${repo}@${branch}`);
  }
  return data.sha;
}

function rawGithubUrl(
  repoPath: string,
  repo = POLICY_UPSTREAM_REPO,
  ref: string,
): string {
  return `https://raw.githubusercontent.com/${repo}/${ref}/${repoPath}`;
}

async function fetchText(url: string): Promise<string> {
  const res = await fetch(url, {
    headers: GITHUB_FETCH_HEADERS,
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} for ${url}`);
  }
  return res.text();
}

export async function fetchPolicyManifest(
  repo = POLICY_UPSTREAM_REPO,
  ref: string,
): Promise<PolicyManifest> {
  const url = rawGithubUrl(`${POLICY_UPSTREAM_PREFIX}${POLICY_MANIFEST_FILENAME}`, repo, ref);
  const text = await fetchText(url);
  return parsePolicyManifest(text);
}

export async function downloadPolicyBlobBytes(
  relativePath: string,
  repo = POLICY_UPSTREAM_REPO,
  ref: string,
): Promise<Buffer> {
  const repoPath = `${POLICY_UPSTREAM_PREFIX}${relativePath}`;
  const res = await fetch(rawGithubUrl(repoPath, repo, ref), {
    headers: GITHUB_FETCH_HEADERS,
    cache: "no-store",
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
  /** Resolved GitHub commit SHA used for raw file fetches. */
  commit: string;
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
    const commit = await resolveUpstreamRefSha(repo, branch);
    const manifest = await fetchPolicyManifest(repo, commit);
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
        commit,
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
      const bytes = await downloadPolicyBlobBytes(entry.path, repo, commit);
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
      commit,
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