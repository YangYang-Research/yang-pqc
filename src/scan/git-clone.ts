import { createHash } from "node:crypto";
import { execFile } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { rename, rm } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { ensureYangPqcResultDir, yangPqcResultDir } from "../cli/auto-report.js";

const execFileAsync = promisify(execFile);
const FETCH_TIMEOUT_MS = 120_000;

const GITHUB_ONLY =
  "Only GitHub is supported for -g/--git (org/repo, github.com URL, or git@github.com:org/repo)";

export interface ParsedGitSource {
  remoteUrl: string;
  ref?: string;
  display: string;
  owner: string;
  repo: string;
}

/** GitHub: `org/repo`, HTTPS, or `git@github.com:org/repo` (+ optional `#ref`). */
export function parseGitScanSource(raw: string): ParsedGitSource {
  const trimmed = raw.trim();
  if (!trimmed) throw new Error("Empty git source");

  const hash = trimmed.lastIndexOf("#");
  let ref: string | undefined;
  let urlPart = trimmed;
  if (hash > 0 && hash < trimmed.length - 1) {
    ref = trimmed.slice(hash + 1).trim() || undefined;
    urlPart = trimmed.slice(0, hash);
  }

  const { remoteUrl, owner, repo } = normalizeGithubRemote(urlPart.trim());
  const display = ref ? `${remoteUrl}#${ref}` : remoteUrl;
  return { remoteUrl, ref, display, owner, repo };
}

function normalizeGithubRemote(s: string): { remoteUrl: string; owner: string; repo: string } {
  if (!s) throw new Error("Empty git source");
  if (/^[\w.-]+\/[\w.-]+(?:\.git)?$/i.test(s)) {
    const slug = s.replace(/\.git$/i, "");
    const [owner, repo] = slug.split("/");
    return {
      remoteUrl: `https://github.com/${owner}/${repo}.git`,
      owner: owner!,
      repo: repo!,
    };
  }
  const slug = parseGithubSlug(s);
  if (!slug) throw new Error(GITHUB_ONLY);
  return {
    remoteUrl: `https://github.com/${slug.owner}/${slug.repo}.git`,
    owner: slug.owner,
    repo: slug.repo,
  };
}

function githubCacheDir(cwd: string, remoteUrl: string, ref?: string): string {
  const key = createHash("sha256").update(`${remoteUrl}\0${ref ?? ""}`).digest("hex").slice(0, 16);
  return join(yangPqcResultDir(cwd), "git-cache", key);
}

/** Local checkout path for `-g/--git` (same dir `materializeGitScanRoot` uses). */
export function plannedGitCheckoutPath(source: string, cwd = process.cwd()): string {
  const { remoteUrl, ref } = parseGitScanSource(source);
  return githubCacheDir(cwd, remoteUrl, ref);
}

export async function isGhAvailable(): Promise<boolean> {
  try {
    await execFileAsync("gh", ["--version"]);
    return true;
  } catch {
    return false;
  }
}

/** GitHub `owner/repo` from HTTPS or git@ remote. */
export function parseGithubSlug(remoteUrl: string): { owner: string; repo: string } | null {
  const m = remoteUrl.match(/github\.com[:/]([^/]+)\/([^/?#]+?)(?:\.git)?$/i);
  if (!m) return null;
  return { owner: m[1]!, repo: m[2]! };
}

async function githubDefaultBranch(owner: string, repo: string): Promise<string> {
  const res = await fetch(`https://api.github.com/repos/${owner}/${repo}`, {
    headers: { Accept: "application/vnd.github+json", "User-Agent": "yang-pqc-scan" },
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(`GitHub API ${res.status} for ${owner}/${repo}`);
  }
  const data = (await res.json()) as { default_branch?: string };
  return data.default_branch ?? "main";
}

async function extractZipArchive(zipPath: string, into: string): Promise<void> {
  mkdirSync(into, { recursive: true });
  try {
    await execFileAsync("tar", ["-xf", zipPath, "-C", into]);
    return;
  } catch {
  }
  try {
    await execFileAsync("unzip", ["-q", "-o", zipPath, "-d", into]);
    return;
  } catch {
  }
  throw new Error("Cannot extract zip (ensure tar or unzip is on PATH)");
}

async function extractGithubZipToDir(zipPath: string, dir: string): Promise<void> {
  const extractInto = `${dir}.extract-tmp`;
  await rm(extractInto, { recursive: true, force: true });
  mkdirSync(extractInto, { recursive: true });
  await extractZipArchive(zipPath, extractInto);
  const top = readdirSync(extractInto)[0];
  if (!top) throw new Error("GitHub archive was empty");
  await rm(dir, { recursive: true, force: true });
  await rename(join(extractInto, top), dir);
  await rm(extractInto, { recursive: true, force: true });
}

async function materializeGithubGh(
  owner: string,
  repo: string,
  ref: string | undefined,
  dir: string,
): Promise<string> {
  const staging = `${dir}.staging`;
  const zipPath = join(staging, "repo.zip");
  await rm(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  const refSeg = ref ?? "HEAD";
  const endpoint = `repos/${owner}/${repo}/zipball/${encodeURIComponent(refSeg)}`;
  let zipBody: Buffer;
  try {
    const { stdout } = await execFileAsync("gh", ["api", endpoint], {
      encoding: "buffer",
      maxBuffer: 256 * 1024 * 1024,
    });
    zipBody = stdout;
  } catch (err: unknown) {
    const e = err as { stderr?: string | Buffer; message?: string };
    const stderr = e.stderr ? String(e.stderr).trim() : "";
    throw new Error(stderr || e.message || "gh api zipball failed");
  }
  if (!zipBody.length) throw new Error("gh api returned empty zipball");
  writeFileSync(zipPath, zipBody);
  await extractGithubZipToDir(zipPath, dir);
  await rm(staging, { recursive: true, force: true }).catch(() => undefined);
  return dir;
}

async function materializeGithubZip(
  owner: string,
  repo: string,
  ref: string | undefined,
  dir: string,
): Promise<string> {
  const branch = ref ?? (await githubDefaultBranch(owner, repo));
  const url = `https://github.com/${owner}/${repo}/archive/refs/heads/${encodeURIComponent(branch)}.zip`;
  const res = await fetch(url, {
    redirect: "follow",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  if (!res.ok) {
    throw new Error(
      `GitHub public zip failed (${res.status}). Install gh for private repos, or check branch "${branch}".`,
    );
  }
  const staging = `${dir}.staging`;
  const zipPath = join(staging, "repo.zip");
  await rm(staging, { recursive: true, force: true });
  mkdirSync(staging, { recursive: true });
  writeFileSync(zipPath, Buffer.from(await res.arrayBuffer()));
  await extractGithubZipToDir(zipPath, dir);
  await rm(staging, { recursive: true, force: true }).catch(() => undefined);
  return dir;
}

/** Fetch GitHub tree under `yang-pqc-result/git-cache/` via gh or public zip. */
export async function materializeGitScanRoot(source: string, cwd = process.cwd()): Promise<string> {
  ensureYangPqcResultDir(cwd);
  const { remoteUrl, ref, owner, repo } = parseGitScanSource(source);
  const dir = githubCacheDir(cwd, remoteUrl, ref);

  if (existsSync(dir)) {
    await rm(dir, { recursive: true, force: true });
  }

  if (await isGhAvailable()) {
    return materializeGithubGh(owner, repo, ref, dir);
  }
  return materializeGithubZip(owner, repo, ref, dir);
}